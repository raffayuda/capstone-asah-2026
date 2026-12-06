import { env } from '../../config/env.js'
import { estimateDeliveryEta } from '../delivery-eta-service.js'
import { createOrder, normalizePhone } from '../orders-service.js'
import { prisma } from '../prisma.js'
import { DEPOT_PROFILE_SELECT, normalizeQrisMerchantName } from '../qris.js'
import { getWaterQualityOverview } from '../water-quality-service.js'

function parseArgs(rawArgs) {
  if (!rawArgs) return {}
  if (typeof rawArgs === 'object') return rawArgs
  try {
    return JSON.parse(String(rawArgs))
  } catch {
    return {}
  }
}

export function getAgentTools({ allowOrderCreation = true } = {}) {
  const tools = [
    {
      type: 'function',
      function: {
        name: 'get_depot_catalog',
        description:
          'Ambil profil depot resmi, daftar produk/layanan aktif beserta harga terbaru, jam operasional, dan ongkos kirim.',
        parameters: {
          type: 'object',
          properties: {},
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'get_water_quality_status',
        description:
          'Ambil hasil pemeriksaan kualitas air terakhir (pH, TDS, inspeksi visual foto, status aman/waspada) serta status kapasitas filter depot.',
        parameters: {
          type: 'object',
          properties: {},
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'estimate_delivery_eta',
        description:
          'Hitung estimasi waktu pengantaran galon dalam menit menggunakan model ML ETA berdasarkan jarak (km), jumlah galon, dan cuaca.',
        parameters: {
          type: 'object',
          properties: {
            distanceKm: {
              type: 'number',
              description: 'Perkiraan jarak antar dari depot dalam kilometer (0.5 - 30).',
            },
            quantity: {
              type: 'integer',
              description: 'Total jumlah galon yang dipesan.',
            },
            weather: {
              type: 'string',
              enum: ['Clear', 'Rainy', 'Foggy', 'Windy'],
              description: 'Kondisi cuaca saat ini.',
            },
          },
          required: ['distanceKm'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'check_order_status',
        description:
          'Periksa status pesanan dan status pembayaran pelanggan berdasarkan nomor pesanan (dan nomor HP/WA untuk verifikasi privasi).',
        parameters: {
          type: 'object',
          properties: {
            orderNumber: {
              type: 'string',
              description: 'Nomor pesanan, misalnya ORD-20261204-ABCDEF.',
            },
            customerPhone: {
              type: 'string',
              description: 'Nomor HP/WhatsApp pelanggan.',
            },
          },
          required: ['orderNumber'],
        },
      },
    },
  ]

  if (allowOrderCreation) {
    tools.push({
      type: 'function',
      function: {
        name: 'create_order_draft',
        description:
          'Buat draf pesanan baru ke antrean depot jika pelanggan sudah memberi data lengkap: nama, nomor HP/WA (kecuali sudah terdeteksi dari chat WA/Telegram), jumlah & produk, metode terima (PICKUP/DELIVERY + alamat jika DELIVERY), dan metode bayar (TUNAI/NON_TUNAI).',
        parameters: {
          type: 'object',
          properties: {
            customerName: { type: 'string' },
            customerPhone: { type: 'string' },
            fulfillmentType: { type: 'string', enum: ['PICKUP', 'DELIVERY'] },
            address: { type: 'string' },
            paymentMethod: { type: 'string', enum: ['TUNAI', 'NON_TUNAI'] },
            deliveryDistanceKm: { type: 'number' },
            notes: { type: 'string' },
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  productId: { type: 'string' },
                  productName: { type: 'string' },
                  quantity: { type: 'integer' },
                },
                required: ['quantity'],
              },
            },
          },
          required: ['customerName', 'fulfillmentType', 'paymentMethod', 'items'],
        },
      },
    })
  }

  return tools
}

export async function executeAgentTool(name, rawArgs, context = {}) {
  const args = parseArgs(rawArgs)

  try {
    if (name === 'get_depot_catalog') {
      const [profile, products] = await Promise.all([
        prisma.depotProfile.findUnique({ where: { id: 'depot' }, select: DEPOT_PROFILE_SELECT }),
        prisma.product.findMany({
          where: { isActive: true },
          select: { id: true, name: true, description: true, price: true },
          orderBy: { createdAt: 'asc' },
        }),
      ])

      return {
        ok: true,
        depot: profile
          ? {
              name: profile.name,
              address: profile.address,
              phone: profile.phone,
              whatsapp: profile.whatsapp,
              openingHours: profile.openingHours,
              qrisMerchantName: normalizeQrisMerchantName(profile.qrisMerchantName),
            }
          : null,
        deliveryFee: env.ORDER_DELIVERY_FEE,
        products,
      }
    }

    if (name === 'get_water_quality_status') {
      const overview = await getWaterQualityOverview()
      const latest = overview.latestCheck
      const primaryFilter = overview.filters?.[0] ?? null

      return {
        ok: true,
        latestCheck: latest
          ? {
              checkedAt: latest.checkedAt,
              riskStatus: latest.riskStatus,
              ph: latest.ph,
              tdsPpm: latest.tdsPpm,
              visualLabel: latest.visualLabel,
              recommendedAction: latest.recommendedAction,
            }
          : null,
        primaryFilter: primaryFilter
          ? {
              name: primaryFilter.name,
              usagePercent: primaryFilter.usagePercent,
              estimatedDaysRemaining: primaryFilter.estimatedDaysRemaining,
            }
          : null,
      }
    }

    if (name === 'estimate_delivery_eta') {
      const eta = await estimateDeliveryEta({
        distanceKm: Number(args.distanceKm) || 3,
        quantity: Number(args.quantity) || 1,
        weather: args.weather || 'Clear',
      })
      return {
        ok: true,
        estimatedMinutes: eta.estimatedMinutes,
        minMinutes: eta.minMinutes,
        maxMinutes: eta.maxMinutes,
        model: eta.selectedModel,
        source: eta.source,
      }
    }

    if (name === 'check_order_status') {
      const orderNumber = String(args.orderNumber ?? '').trim().toUpperCase()
      if (!orderNumber) {
        return { ok: false, error: 'Nomor pesanan wajib diisi.' }
      }

      const order = await prisma.order.findUnique({
        where: { orderNumber },
        include: { items: true },
      })

      if (!order) {
        return { ok: false, error: `Pesanan ${orderNumber} tidak ditemukan.` }
      }

      const callerPhone = normalizePhone(args.customerPhone || context.senderPhone || '')
      if (!context.isStaff && (!callerPhone || normalizePhone(order.customerPhone) !== callerPhone)) {
        return {
          ok: false,
          error: 'Verifikasi gagal: nomor HP/WhatsApp harus cocok dengan pemesan.',
        }
      }

      return {
        ok: true,
        orderNumber: order.orderNumber,
        status: order.status,
        paymentStatus: order.paymentStatus,
        paymentMethod: order.paymentMethod,
        fulfillmentType: order.fulfillmentType,
        totalAmount: order.totalAmount,
        estimatedDeliveryMinutes: order.estimatedDeliveryMinutes,
        items: order.items.map((item) => ({
          name: item.productNameSnapshot,
          quantity: item.quantity,
        })),
      }
    }

    if (name === 'create_order_draft') {
      if (context.existingOrder?.orderNumber) {
        return {
          ok: true,
          reused: true,
          orderNumber: context.existingOrder.orderNumber,
          paymentMethod: context.existingOrder.paymentMethod,
          estimatedDeliveryMinutes: context.existingOrder.estimatedDeliveryMinutes ?? null,
        }
      }

      if (context.createdOrder?.orderNumber) {
        return {
          ok: true,
          reused: true,
          orderNumber: context.createdOrder.orderNumber,
          paymentMethod: context.createdOrder.paymentMethod,
          estimatedDeliveryMinutes: context.createdOrder.estimatedDeliveryMinutes ?? null,
        }
      }

      const phone = normalizePhone(args.customerPhone || context.senderPhone || '')
      if (phone.length < 9) {
        return {
          ok: false,
          error: 'Nomor HP/WhatsApp pelanggan wajib diisi minimal 9 digit sebelum membuat pesanan.',
        }
      }

      const catalog = await prisma.product.findMany({
        where: { isActive: true },
        select: { id: true, name: true, price: true },
        orderBy: { createdAt: 'asc' },
      })

      const requestedItems = Array.isArray(args.items) ? args.items : []
      const resolvedItems = []
      for (const reqItem of requestedItems) {
        const qty = Number.parseInt(String(reqItem?.quantity ?? 1), 10)
        if (!Number.isFinite(qty) || qty < 1) continue

        let match = reqItem?.productId
          ? catalog.find((p) => p.id === reqItem.productId)
          : null

        if (!match && reqItem?.productName) {
          const needle = String(reqItem.productName).toLowerCase()
          match =
            catalog.find((p) => p.name.toLowerCase().includes(needle)) ||
            catalog.find((p) => {
              const size = p.name.match(/(\d+)\s*(?:liter|l)/i)?.[1]
              return size && needle.includes(size)
            })
        }

        if (!match && catalog.length > 0) {
          match = catalog[0]
        }

        if (match) {
          resolvedItems.push({ productId: match.id, quantity: qty })
        }
      }

      if (resolvedItems.length === 0) {
        return { ok: false, error: 'Layanan/produk belum dipilih dari katalog depot.' }
      }

      const source = context.channel || 'WEB'
      const created = await createOrder({
        source,
        customerName: args.customerName || context.contactName || 'Pelanggan',
        customerPhone: phone,
        fulfillmentType: args.fulfillmentType || 'PICKUP',
        address: args.address || null,
        paymentMethod: args.paymentMethod || 'TUNAI',
        deliveryDistanceKm: args.deliveryDistanceKm ?? null,
        notes: args.notes || 'Dibuat oleh AI Agent Depot',
        items: resolvedItems,
      })

      if (context.channel === 'TELEGRAM' && context.chatId && created.customerId) {
        await prisma.customer
          .update({
            where: { id: created.customerId },
            data: { telegramChatId: String(context.chatId) },
          })
          .catch(() => {})
      }

      context.createdOrder = created

      return {
        ok: true,
        orderNumber: created.orderNumber,
        status: created.status,
        paymentMethod: created.paymentMethod,
        totalAmount: created.totalAmount,
        estimatedDeliveryMinutes: created.estimatedDeliveryMinutes ?? null,
        trackingUrl: `${(env.CLIENT_ORIGIN.split(',')[0] || '').trim().replace(/\/$/, '')}/pesanan/${created.orderNumber}?token=${created.accessToken}`,
      }
    }

    return { ok: false, error: `Tool '${name}' tidak dikenali.` }
  } catch (error) {
    return {
      ok: false,
      error: error?.message || `Gagal menjalankan tool ${name}.`,
    }
  }
}
