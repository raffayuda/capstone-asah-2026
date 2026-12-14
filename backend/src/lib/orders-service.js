import fs from 'node:fs/promises'
import path from 'node:path'

import { env } from '../config/env.js'
import { analyzePaymentProof } from './ai/vision.js'
import { jakartaDateKey } from './datetime.js'
import { ApiError } from './errors.js'
import {
  FULFILLMENT_TYPE,
  ORDER_STATUS,
  ORDER_STATUS_LABEL,
  PAYMENT_STATUS,
  PROOF_VERIFICATION,
  STAFF_TRANSITIONS,
} from './order-status.js'
import { prisma } from './prisma.js'
import {
  buildTransactionItems,
  generateOrderNumber,
  generateTransactionNumber,
  sumItems,
} from './transactions-service.js'
import { readUploadedFileBuffer, resolveOrderProofBuffer } from './media-helper.js'
import { proofAbsolutePath } from './upload.js'

/**
 * Satu pintu untuk seluruh siklus pesanan: dibuat dari web, WhatsApp, manual,
 * atau langganan; diproses petugas; lalu menjadi transaksi keuangan.
 *
 * Aturan penting:
 * - Harga selalu diambil dari katalog, bukan dari klien.
 * - Pesanan tidak pernah langsung menjadi transaksi saat dibuat.
 * - Pesanan non-tunai hanya boleh diselesaikan setelah bukti terverifikasi,
 *   atau setelah petugas menyatakan uang sudah diterima.
 */

export const orderDetailInclude = {
  items: true,
  events: { orderBy: { createdAt: 'asc' } },
  proof: {
    select: {
      id: true,
      originalFileName: true,
      mimeType: true,
      fileSize: true,
      uploadedAt: true,
      verificationStatus: true,
      verifiedAt: true,
      note: true,
    },
  },
  customer: { select: { id: true, name: true, phone: true, address: true } },
  convertedTransaction: {
    select: { id: true, transactionNumber: true, totalAmount: true, status: true },
  },
  payments: {
    orderBy: { createdAt: 'desc' },
    take: 5,
    select: {
      id: true,
      provider: true,
      providerPaymentId: true,
      paymentLinkUrl: true,
      status: true,
      expiresAt: true,
      paidAt: true,
      amount: true,
      fee: true,
      netAmount: true,
      createdAt: true,
    },
  },
  messages: {
    orderBy: { createdAt: 'asc' },
    take: 100,
    select: {
      id: true,
      direction: true,
      body: true,
      createdAt: true,
      mediaStorageKey: true,
      classificationLabel: true,
      classificationConfidence: true,
    },
  },
  telegramMessages: {
    orderBy: { createdAt: 'asc' },
    take: 100,
    select: {
      id: true,
      direction: true,
      body: true,
      createdAt: true,
      mediaStorageKey: true,
      classificationLabel: true,
      classificationConfidence: true,
    },
  },
}

const orderListInclude = {
  items: {
    select: {
      id: true,
      productId: true,
      productNameSnapshot: true,
      unitPriceSnapshot: true,
      quantity: true,
      subtotal: true,
    },
  },
  proof: { select: { verificationStatus: true, note: true } },
  convertedTransaction: { select: { id: true, transactionNumber: true } },
}

const publicOrderInclude = {
  items: true,
  events: { orderBy: { createdAt: 'asc' } },
  proof: {
    select: {
      id: true,
      originalFileName: true,
      uploadedAt: true,
      verificationStatus: true,
      note: true,
    },
  },
  convertedTransaction: {
    select: { transactionNumber: true, totalAmount: true, status: true },
  },
  payments: {
    orderBy: { createdAt: 'desc' },
    take: 3,
    select: {
      id: true,
      provider: true,
      status: true,
      paymentLinkUrl: true,
      expiresAt: true,
      paidAt: true,
      amount: true,
    },
  },
}

export function normalizePhone(value) {
  const digits = String(value ?? '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('0')) return `62${digits.slice(1)}`
  if (digits.startsWith('62')) return digits
  if (digits.startsWith('8')) return `62${digits}`
  return digits
}

function parseScheduledAt(value) {
  if (!value) return null

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    throw ApiError.badRequest('Jadwal pengantaran tidak valid.')
  }

  const now = Date.now()
  if (date.getTime() < now - 5 * 60 * 1000) {
    throw ApiError.unprocessable('Jadwal pengantaran sudah lewat.')
  }

  if (date.getTime() > now + env.ORDER_MAX_DAYS_AHEAD * 24 * 60 * 60 * 1000) {
    throw ApiError.unprocessable(
      `Jadwal pengantaran maksimal ${env.ORDER_MAX_DAYS_AHEAD} hari ke depan.`,
    )
  }

  return date
}

function cleanText(value, max) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  return trimmed.slice(0, max)
}

/**
 * Token akses publik tidak boleh ikut ke respons dashboard: operator tidak
 * membutuhkannya, dan tautan pelanggan hanya boleh beredar lewat pelanggan.
 */
function withoutAccessToken(order) {
  const { accessToken, ...rest } = order
  return rest
}

async function upsertCustomer(tx, { name, phone, address }) {
  return tx.customer.upsert({
    where: { phone },
    update: {
      ...(name ? { name } : {}),
      ...(address ? { address } : {}),
    },
    create: {
      phone,
      name: name ?? null,
      address: address ?? null,
    },
  })
}

export async function createOrder(input) {
  const {
    source = 'WEB',
    customerName,
    customerPhone,
    address,
    notes,
    items = [],
    fulfillmentType = FULFILLMENT_TYPE.PICKUP,
    scheduledAt,
    paymentMethod = 'TUNAI',
    createdById = null,
    allowOptionalCustomerFields = false,
    includeDeliveryFee = true,
  } = input

  if (!Array.isArray(items) || items.length === 0) {
    throw ApiError.unprocessable('Pesanan harus berisi minimal satu layanan.')
  }

  const rawPhone = cleanText(customerPhone, 30)
  const phone = rawPhone ? normalizePhone(rawPhone) : ''
  if (!allowOptionalCustomerFields || rawPhone) {
    if (phone.length < 9 || phone.length > 15) {
      throw ApiError.unprocessable('Nomor WhatsApp tidak valid.')
    }
  }

  if (!Object.values(FULFILLMENT_TYPE).includes(fulfillmentType)) {
    throw ApiError.badRequest('Jenis penerimaan pesanan tidak dikenal.')
  }

  if (!['TUNAI', 'NON_TUNAI'].includes(paymentMethod)) {
    throw ApiError.badRequest('Metode pembayaran tidak dikenal.')
  }

  const deliveryAddress = cleanText(address, 300)
  if (
    !allowOptionalCustomerFields &&
    fulfillmentType === FULFILLMENT_TYPE.DELIVERY &&
    (!deliveryAddress || deliveryAddress.length < 8)
  ) {
    throw ApiError.unprocessable(
      'Alamat pengantaran wajib diisi minimal 8 karakter untuk pesanan antar.',
    )
  }

  const preparedItems = await buildTransactionItems(items)
  const subtotal = sumItems(preparedItems)
  const deliveryFee =
    fulfillmentType === FULFILLMENT_TYPE.DELIVERY && includeDeliveryFee
      ? env.ORDER_DELIVERY_FEE
      : 0
  const totalAmount = subtotal + deliveryFee
  const schedule = parseScheduledAt(scheduledAt)
  const name = cleanText(customerName, 120)
  const orderNumber = await generateOrderNumber(jakartaDateKey())

  return prisma.$transaction(async (tx) => {
    const customer = phone
      ? await upsertCustomer(tx, {
          name,
          phone,
          address: deliveryAddress,
        })
      : null

    return tx.order.create({
      data: {
        orderNumber,
        source,
        status: ORDER_STATUS.BARU,
        fulfillmentType,
        customerId: customer?.id ?? null,
        customerName: name ?? customer?.name ?? null,
        customerPhone: phone,
        address: fulfillmentType === FULFILLMENT_TYPE.DELIVERY ? deliveryAddress : null,
        scheduledAt: schedule,
        notes: cleanText(notes, 1000),
        paymentMethod,
        paymentStatus: PAYMENT_STATUS.BELUM_BAYAR,
        subtotal,
        deliveryFee,
        totalAmount,
        createdById,
        items: { create: preparedItems },
        events: {
          create: {
            status: ORDER_STATUS.BARU,
            note:
              source === 'WEB'
                ? 'Pesanan dibuat dari halaman publik'
                : `Pesanan dibuat (${source})`,
            actorType: source === 'WEB' ? 'CUSTOMER' : 'SYSTEM',
          },
        },
      },
      include: orderDetailInclude,
    })
  })
}

export async function getOrderById(id) {
  const order = await prisma.order.findUnique({
    where: { id },
    include: orderDetailInclude,
  })

  if (!order) throw ApiError.notFound('Pesanan tidak ditemukan.')

  return withoutAccessToken(order)
}

export async function getOrderForCustomer(orderNumber, token) {
  if (!orderNumber || !token) {
    throw ApiError.notFound('Pesanan tidak ditemukan.')
  }

  const order = await prisma.order.findUnique({
    where: { orderNumber },
    include: publicOrderInclude,
  })

  if (!order || order.accessToken !== token) {
    throw ApiError.notFound('Pesanan tidak ditemukan atau tautan sudah tidak berlaku.')
  }

  const { accessToken, ...safe } = order
  return safe
}

export async function updateOrderStatus({ orderId, status, note, actor }) {
  const order = await prisma.order.findUnique({ where: { id: orderId } })
  if (!order) throw ApiError.notFound('Pesanan tidak ditemukan.')

  if (order.convertedTransactionId) {
    throw ApiError.conflict('Pesanan sudah menjadi transaksi dan statusnya terkunci.')
  }

  if (order.status === ORDER_STATUS.DIBATALKAN) {
    throw ApiError.conflict('Pesanan sudah dibatalkan.')
  }

  if (status === ORDER_STATUS.SELESAI) {
    throw ApiError.unprocessable(
      'Pesanan diselesaikan lewat tombol "Selesaikan dan buat transaksi" agar tercatat di laporan.',
    )
  }

  if (status === ORDER_STATUS.DIBATALKAN) {
    throw ApiError.unprocessable(
      'Gunakan pembatalan pesanan agar alasan pembatalan ikut tercatat.',
    )
  }

  const allowed = STAFF_TRANSITIONS[order.status] ?? []
  if (!allowed.includes(status)) {
    throw ApiError.unprocessable(
      `Status tidak dapat diubah dari ${ORDER_STATUS_LABEL[order.status] ?? order.status} ke ${ORDER_STATUS_LABEL[status] ?? status}.`,
    )
  }

  const now = new Date()

  return prisma.$transaction(async (tx) => {
    const updated = await tx.order.update({
      where: { id: orderId },
      data: {
        status,
        ...(status === ORDER_STATUS.DIKONFIRMASI
          ? { confirmedAt: now, confirmedById: actor.user.id }
          : {}),
      },
      include: orderDetailInclude,
    })

    await tx.orderEvent.create({
      data: {
        orderId,
        status,
        note: cleanText(note, 300),
        actorType: 'STAFF',
        actorId: actor.user.id,
      },
    })

    await tx.auditLog.create({
      data: {
        actorId: actor.user.id,
        action: 'ORDER_STATUS_UPDATED',
        entityType: 'Order',
        entityId: orderId,
        metadata: { from: order.status, to: status },
      },
    })

    return withoutAccessToken(updated)
  })
}

export async function completeOrder({ orderId, actor, paymentMethod, notes, markPaid = false }) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true, proof: true },
  })

  if (!order) throw ApiError.notFound('Pesanan tidak ditemukan.')

  if (order.convertedTransactionId) {
    throw ApiError.conflict('Pesanan ini sudah menjadi transaksi.')
  }

  if (order.status === ORDER_STATUS.DIBATALKAN) {
    throw ApiError.unprocessable('Pesanan yang dibatalkan tidak dapat diselesaikan.')
  }

  const method = paymentMethod ?? order.paymentMethod
  if (!method) {
    throw ApiError.unprocessable('Tentukan metode pembayaran sebelum menyelesaikan pesanan.')
  }

  if (!['TUNAI', 'NON_TUNAI'].includes(method)) {
    throw ApiError.badRequest('Metode pembayaran tidak dikenal.')
  }

  if (method === 'NON_TUNAI' && order.paymentStatus !== PAYMENT_STATUS.LUNAS && !markPaid) {
    throw ApiError.unprocessable(
      'Bukti pembayaran non-tunai belum terverifikasi. Verifikasi bukti terlebih dahulu, atau konfirmasi bahwa pembayaran sudah diterima.',
    )
  }

  const usableItems = order.items.filter((item) => item.productId)
  if (order.items.length === 0 || usableItems.length !== order.items.length) {
    throw ApiError.unprocessable(
      'Semua item pesanan harus memakai produk katalog sebelum menjadi transaksi.',
    )
  }

  const catalogItems = await buildTransactionItems(
    usableItems.map((item) => ({ productId: item.productId, quantity: item.quantity })),
  )

  const feeItem =
    order.deliveryFee > 0
      ? [
          {
            productId: null,
            productNameSnapshot: 'Ongkos kirim',
            unitPriceSnapshot: order.deliveryFee,
            quantity: 1,
            subtotal: order.deliveryFee,
          },
        ]
      : []

  const transactionItems = [...catalogItems, ...feeItem]
  const subtotal = sumItems(catalogItems)
  const totalAmount = sumItems(transactionItems)
  const now = new Date()
  const transactionNumber = await generateTransactionNumber(jakartaDateKey(now))
  const extraNotes = cleanText(notes, 300)

  return prisma.$transaction(async (tx) => {
    const transaction = await tx.transaction.create({
      data: {
        transactionNumber,
        transactionAt: now,
        cashierId: actor.user.id,
        customerId: order.customerId ?? null,
        customerName: order.customerName ?? null,
        customerPhone: order.customerPhone || null,
        fulfillmentType: order.fulfillmentType ?? FULFILLMENT_TYPE.PICKUP,
        address: order.address ?? null,
        paymentMethod: method,
        status: 'SELESAI',
        totalAmount,
        notes: `Pesanan ${order.orderNumber}${extraNotes ? ` (${extraNotes})` : ''}`,
        items: { create: transactionItems },
        ...(order.proof
          ? {
              proof: {
                create: {
                  storageKey: order.proof.storageKey,
                  originalFileName: order.proof.originalFileName,
                  mimeType: order.proof.mimeType,
                  fileSize: order.proof.fileSize,
                  imageData: order.proof.imageData,
                  uploadedById: order.proof.verifiedById || actor.user.id,
                  uploadedAt: order.proof.uploadedAt,
                  verificationStatus: order.proof.verificationStatus,
                  verifiedAt: order.proof.verifiedAt,
                  verifiedById: order.proof.verifiedById,
                  verificationNote: order.proof.note,
                },
              },
            }
          : {}),
      },
    })

    const updatedOrder = await tx.order.update({
      where: { id: orderId },
      data: {
        status: ORDER_STATUS.SELESAI,
        paymentMethod: method,
        paymentStatus: PAYMENT_STATUS.LUNAS,
        paidAt: order.paidAt ?? now,
        subtotal,
        totalAmount,
        confirmedAt: order.confirmedAt ?? now,
        confirmedById: order.confirmedById ?? actor.user.id,
        completedAt: now,
        convertedTransactionId: transaction.id,
      },
      include: orderDetailInclude,
    })

    await tx.orderEvent.create({
      data: {
        orderId,
        status: ORDER_STATUS.SELESAI,
        note: `Transaksi ${transactionNumber} dibuat`,
        actorType: 'STAFF',
        actorId: actor.user.id,
      },
    })

    await tx.auditLog.create({
      data: {
        actorId: actor.user.id,
        action: 'ORDER_COMPLETED',
        entityType: 'Order',
        entityId: orderId,
        metadata: { transactionNumber, totalAmount, paymentMethod: method },
      },
    })

    return { order: withoutAccessToken(updatedOrder), transaction }
  })
}

export async function updateOrder({ orderId, data, actor }) {
  const existing = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true },
  })

  if (!existing) throw ApiError.notFound('Pesanan tidak ditemukan.')

  if (existing.convertedTransactionId || existing.status === ORDER_STATUS.SELESAI) {
    throw ApiError.conflict('Pesanan yang sudah menjadi transaksi tidak dapat diubah.')
  }

  if (existing.status === ORDER_STATUS.DIBATALKAN) {
    throw ApiError.conflict('Pesanan yang sudah dibatalkan tidak dapat diubah.')
  }

  const fulfillmentType = data.fulfillmentType ?? existing.fulfillmentType
  if (!Object.values(FULFILLMENT_TYPE).includes(fulfillmentType)) {
    throw ApiError.badRequest('Jenis penerimaan pesanan tidak dikenal.')
  }

  const paymentMethod =
    data.paymentMethod !== undefined ? data.paymentMethod : existing.paymentMethod
  if (paymentMethod && !['TUNAI', 'NON_TUNAI'].includes(paymentMethod)) {
    throw ApiError.badRequest('Metode pembayaran tidak dikenal.')
  }

  const customerName =
    data.customerName !== undefined
      ? cleanText(data.customerName, 120)
      : existing.customerName

  const phoneProvided = data.customerPhone !== undefined
  let customerPhone = existing.customerPhone
  if (phoneProvided) {
    const rawPhone = cleanText(data.customerPhone, 30)
    const normalized = rawPhone ? normalizePhone(rawPhone) : ''
    if (normalized && (normalized.length < 9 || normalized.length > 15)) {
      throw ApiError.unprocessable('Nomor HP/WhatsApp harus terdiri dari 9 hingga 15 digit.')
    }
    customerPhone = normalized
  }

  const address =
    fulfillmentType === FULFILLMENT_TYPE.DELIVERY
      ? (data.address !== undefined ? cleanText(data.address, 300) : existing.address)
      : null
  const notes = data.notes !== undefined ? cleanText(data.notes, 1000) : existing.notes

  let preparedItems = null
  let subtotal = existing.subtotal ?? sumItems(existing.items)
  if (data.items !== undefined) {
    preparedItems = await buildTransactionItems(data.items)
    subtotal = sumItems(preparedItems)
  }

  let deliveryFee = existing.deliveryFee ?? 0
  if (fulfillmentType !== FULFILLMENT_TYPE.DELIVERY) {
    deliveryFee = 0
  } else if (data.includeDeliveryFee !== undefined) {
    deliveryFee = data.includeDeliveryFee ? env.ORDER_DELIVERY_FEE : 0
  } else if (existing.fulfillmentType !== FULFILLMENT_TYPE.DELIVERY) {
    deliveryFee = env.ORDER_DELIVERY_FEE
  }

  const totalAmount =
    subtotal !== null && subtotal !== undefined ? subtotal + deliveryFee : null

  return prisma.$transaction(async (tx) => {
    let customerId = existing.customerId
    if (phoneProvided) {
      if (customerPhone) {
        const customer = await upsertCustomer(tx, {
          name: customerName,
          phone: customerPhone,
          address,
        })
        customerId = customer.id
      } else {
        customerId = null
      }
    }

    if (preparedItems) {
      await tx.orderItem.deleteMany({ where: { orderId } })
      await tx.orderItem.createMany({
        data: preparedItems.map((item) => ({ ...item, orderId })),
      })
    }

    const updated = await tx.order.update({
      where: { id: orderId },
      data: {
        customerId,
        customerName,
        customerPhone,
        fulfillmentType,
        address,
        notes,
        paymentMethod,
        subtotal,
        deliveryFee,
        totalAmount,
        events: {
          create: {
            status: 'PESANAN_DIUBAH',
            note: 'Detail pesanan diperbarui oleh petugas',
            actorType: 'STAFF',
            actorId: actor.user.id,
          },
        },
      },
      include: orderDetailInclude,
    })

    await tx.auditLog.create({
      data: {
        actorId: actor.user.id,
        action: 'ORDER_UPDATED',
        entityType: 'Order',
        entityId: orderId,
        metadata: {
          orderNumber: existing.orderNumber,
          totalAmount,
          fulfillmentType,
          paymentMethod,
        },
      },
    })

    return withoutAccessToken(updated)
  })
}

export async function deleteOrder({ orderId, actor }) {
  const existing = await prisma.order.findUnique({
    where: { id: orderId },
    include: { proof: { select: { storageKey: true } } },
  })

  if (!existing) throw ApiError.notFound('Pesanan tidak ditemukan.')

  await prisma.$transaction(async (tx) => {
    await tx.auditLog.create({
      data: {
        actorId: actor.user.id,
        action: 'ORDER_DELETED',
        entityType: 'Order',
        entityId: orderId,
        metadata: {
          orderNumber: existing.orderNumber,
          status: existing.status,
          totalAmount: existing.totalAmount,
        },
      },
    })

    await tx.order.delete({ where: { id: orderId } })
  })

  if (existing.proof?.storageKey) {
    await fs.unlink(proofAbsolutePath(existing.proof.storageKey)).catch(() => {})
  }

  return { id: orderId, deleted: true }
}

export async function cancelOrder({ orderId, reason, actor }) {
  const order = await prisma.order.findUnique({ where: { id: orderId } })
  if (!order) throw ApiError.notFound('Pesanan tidak ditemukan.')

  if (order.convertedTransactionId) {
    throw ApiError.conflict('Pesanan sudah menjadi transaksi dan tidak dapat dibatalkan.')
  }

  if (order.status === ORDER_STATUS.DIBATALKAN) {
    throw ApiError.conflict('Pesanan sudah dibatalkan.')
  }

  const cleanReason = cleanText(reason, 300)
  if (!cleanReason || cleanReason.length < 5) {
    throw ApiError.unprocessable('Alasan pembatalan minimal 5 karakter.')
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.order.update({
      where: { id: orderId },
      data: {
        status: ORDER_STATUS.DIBATALKAN,
        cancelReason: cleanReason,
        cancelledAt: new Date(),
      },
      include: orderDetailInclude,
    })

    await tx.orderEvent.create({
      data: {
        orderId,
        status: ORDER_STATUS.DIBATALKAN,
        note: cleanReason,
        actorType: 'STAFF',
        actorId: actor.user.id,
      },
    })

    await tx.auditLog.create({
      data: {
        actorId: actor.user.id,
        action: 'ORDER_CANCELLED',
        entityType: 'Order',
        entityId: orderId,
        metadata: { reason: cleanReason },
      },
    })

    return withoutAccessToken(updated)
  })
}

export async function attachOrderProof({ orderId, file }) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { proof: { select: { storageKey: true } } },
  })

  if (!order) throw ApiError.notFound('Pesanan tidak ditemukan.')

  if (order.status === ORDER_STATUS.DIBATALKAN) {
    throw ApiError.unprocessable('Pesanan yang dibatalkan tidak menerima bukti pembayaran.')
  }

  if (order.convertedTransactionId) {
    throw ApiError.conflict('Pesanan ini sudah menjadi transaksi.')
  }

  if (!file) {
    throw ApiError.badRequest('Berkas bukti pembayaran wajib diunggah.')
  }

  const storageKey = path.basename(file.path)
  const previousKey = order.proof?.storageKey ?? null
  const imageBuffer = await readUploadedFileBuffer(file)

  const proof = await prisma.$transaction(async (tx) => {
    const saved = await tx.orderPaymentProof.upsert({
      where: { orderId },
      update: {
        storageKey,
        originalFileName: file.originalname,
        mimeType: file.mimetype,
        fileSize: file.size,
        imageData: imageBuffer,
        uploadedAt: new Date(),
        verificationStatus: PROOF_VERIFICATION.UNVERIFIED,
        verifiedAt: null,
        verifiedById: null,
        note: null,
      },
      create: {
        orderId,
        storageKey,
        originalFileName: file.originalname,
        mimeType: file.mimetype,
        fileSize: file.size,
        imageData: imageBuffer,
      },
    })

    await tx.order.update({
      where: { id: orderId },
      data: { paymentStatus: PAYMENT_STATUS.MENUNGGU_VERIFIKASI },
    })

    await tx.orderEvent.create({
      data: {
        orderId,
        status: 'BUKTI_DIUPLOAD',
        note: 'Bukti pembayaran diunggah pelanggan',
        actorType: 'CUSTOMER',
      },
    })

    return saved
  })

  if (previousKey && previousKey !== storageKey) {
    await fs.unlink(proofAbsolutePath(previousKey)).catch(() => {})
  }

  await analyzeAndAnnotateOrderProof({ orderId }).catch(() => null)

  return prisma.orderPaymentProof.findUnique({ where: { orderId } }) ?? proof
}

export async function analyzeAndAnnotateOrderProof({ orderId }) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { proof: true },
  })

  if (!order) throw ApiError.notFound('Pesanan tidak ditemukan.')
  if (!order.proof) throw ApiError.unprocessable('Pesanan ini belum memiliki bukti pembayaran.')

  const absPath = order.proof.storageKey ? proofAbsolutePath(order.proof.storageKey) : null
  const buffer = await resolveOrderProofBuffer({
    orderId,
    proof: order.proof,
    proofDiskPath: absPath,
  })
  if (!buffer || buffer.length === 0) return null

  const mime = order.proof.mimeType || 'image/jpeg'
  const base64DataUrl = `data:${mime};base64,${buffer.toString('base64')}`

  const analysis = await analyzePaymentProof({
    base64DataUrl,
    expectedAmount: order.totalAmount,
    orderNumber: order.orderNumber,
  })

  if (!analysis?.noteText) return null

  await prisma.orderPaymentProof.update({
    where: { orderId },
    data: { note: analysis.noteText },
  })

  if (analysis.matchStatus === 'BUKAN_STRUK' || analysis.matchStatus === 'NOMINAL_BEDA') {
    const latestUploadEvent = await prisma.orderEvent.findFirst({
      where: { orderId, status: 'BUKTI_DIUPLOAD' },
      orderBy: { createdAt: 'desc' },
    })
    if (latestUploadEvent && !String(latestUploadEvent.note ?? '').includes('[Vision AI')) {
      const prefix = latestUploadEvent.note ? `${latestUploadEvent.note} · ` : ''
      await prisma.orderEvent
        .update({
          where: { id: latestUploadEvent.id },
          data: { note: `${prefix}${analysis.noteText}`.slice(0, 300) },
        })
        .catch(() => {})
    }
  }

  return analysis
}

export async function verifyOrderProof({ orderId, decision, note, actor }) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { proof: true },
  })

  if (!order) throw ApiError.notFound('Pesanan tidak ditemukan.')
  if (!order.proof) throw ApiError.unprocessable('Pesanan ini belum memiliki bukti pembayaran.')

  if (![PROOF_VERIFICATION.VERIFIED, PROOF_VERIFICATION.REJECTED].includes(decision)) {
    throw ApiError.badRequest('Keputusan verifikasi tidak dikenal.')
  }

  const now = new Date()
  const verified = decision === PROOF_VERIFICATION.VERIFIED

  return prisma.$transaction(async (tx) => {
    await tx.orderPaymentProof.update({
      where: { orderId },
      data: {
        verificationStatus: decision,
        verifiedAt: now,
        verifiedById: actor.user.id,
        note: cleanText(note, 300) ?? order.proof.note,
      },
    })

    const updatedOrder = await tx.order.update({
      where: { id: orderId },
      data: {
        paymentStatus: verified ? PAYMENT_STATUS.LUNAS : PAYMENT_STATUS.BELUM_BAYAR,
        paidAt: verified ? now : null,
      },
      include: orderDetailInclude,
    })

    await tx.orderEvent.create({
      data: {
        orderId,
        status: verified ? 'BUKTI_DIVERIFIKASI' : 'BUKTI_DITOLAK',
        note: cleanText(note, 300),
        actorType: 'STAFF',
        actorId: actor.user.id,
      },
    })

    await tx.auditLog.create({
      data: {
        actorId: actor.user.id,
        action: verified ? 'ORDER_PROOF_VERIFIED' : 'ORDER_PROOF_REJECTED',
        entityType: 'Order',
        entityId: orderId,
        metadata: { note: cleanText(note, 300) },
      },
    })

    return withoutAccessToken(updatedOrder)
  })
}

export async function repeatOrder({ order, source = 'WEB', actor = null }) {
  const productItems = order.items
    .filter((item) => item.productId)
    .map((item) => ({ productId: item.productId, quantity: item.quantity }))

  if (productItems.length === 0) {
    throw ApiError.unprocessable('Pesanan lama tidak memiliki item katalog untuk diulang.')
  }

  const created = await createOrder({
    source,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    address: order.address,
    notes: order.notes,
    items: productItems,
    fulfillmentType: order.fulfillmentType,
    paymentMethod: order.paymentMethod ?? 'TUNAI',
    createdById: actor?.user?.id ?? null,
  })

  await prisma.orderEvent.create({
    data: {
      orderId: created.id,
      status: 'PESANAN_ULANG',
      note: `Pesanan ulang dari ${order.orderNumber}`,
      actorType: actor ? 'STAFF' : 'CUSTOMER',
      actorId: actor?.user?.id ?? null,
    },
  })

  return created
}

export async function createSubscription({
  customerId,
  productId,
  quantity = 1,
  intervalDays = 7,
  nextRunAt,
  address,
  fulfillmentType = FULFILLMENT_TYPE.DELIVERY,
  notes,
}) {
  const customer = await prisma.customer.findUnique({ where: { id: customerId } })
  if (!customer) throw ApiError.notFound('Pelanggan tidak ditemukan.')

  const product = await prisma.product.findUnique({ where: { id: productId } })
  if (!product || !product.isActive) {
    throw ApiError.unprocessable('Produk langganan tidak tersedia.')
  }

  const qty = Number(quantity)
  if (!Number.isInteger(qty) || qty < 1 || qty > 999) {
    throw ApiError.unprocessable('Jumlah langganan tidak valid.')
  }

  const interval = Number(intervalDays)
  if (!Number.isInteger(interval) || interval < 1 || interval > 90) {
    throw ApiError.unprocessable('Interval langganan harus 1 sampai 90 hari.')
  }

  if (!Object.values(FULFILLMENT_TYPE).includes(fulfillmentType)) {
    throw ApiError.badRequest('Jenis penerimaan langganan tidak dikenal.')
  }

  const firstRun = nextRunAt ? new Date(nextRunAt) : new Date(Date.now() + interval * 86400000)
  if (Number.isNaN(firstRun.getTime())) {
    throw ApiError.badRequest('Jadwal langganan tidak valid.')
  }

  return prisma.subscription.create({
    data: {
      customerId,
      productId,
      quantity: qty,
      intervalDays: interval,
      nextRunAt: firstRun,
      address: cleanText(address, 300) ?? customer.address ?? null,
      fulfillmentType,
      notes: cleanText(notes, 300),
    },
    include: {
      customer: { select: { id: true, name: true, phone: true } },
      product: { select: { id: true, name: true, price: true } },
    },
  })
}

export async function runSubscription({ subscriptionId, actor }) {
  const subscription = await prisma.subscription.findUnique({
    where: { id: subscriptionId },
    include: { customer: true, product: true },
  })

  if (!subscription) throw ApiError.notFound('Langganan tidak ditemukan.')
  if (!subscription.isActive) throw ApiError.unprocessable('Langganan sedang nonaktif.')

  const order = await createOrder({
    source: 'LANGGANAN',
    customerName: subscription.customer.name,
    customerPhone: subscription.customer.phone,
    address: subscription.address ?? subscription.customer.address,
    fulfillmentType: subscription.fulfillmentType,
    notes: subscription.notes,
    paymentMethod: 'TUNAI',
    items: [{ productId: subscription.productId, quantity: subscription.quantity }],
  })

  const base = subscription.nextRunAt.getTime() > Date.now() ? subscription.nextRunAt : new Date()
  const next = new Date(base.getTime() + subscription.intervalDays * 86400000)

  const updated = await prisma.subscription.update({
    where: { id: subscription.id },
    data: { nextRunAt: next },
    include: {
      customer: { select: { id: true, name: true, phone: true } },
      product: { select: { id: true, name: true, price: true } },
    },
  })

  if (actor?.user?.id) {
    await prisma.auditLog.create({
      data: {
        actorId: actor.user.id,
        action: 'SUBSCRIPTION_ORDER_CREATED',
        entityType: 'Subscription',
        entityId: subscription.id,
        metadata: { orderNumber: order.orderNumber },
      },
    })
  }

  return { subscription: updated, order }
}

export async function listCustomers({ page = 1, pageSize = 20, search }) {
  const where = search
    ? {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { phone: { contains: search } },
        ],
      }
    : {}

  const [customers, total] = await Promise.all([
    prisma.customer.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        _count: { select: { orders: true, subscriptions: true } },
        orders: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            orderNumber: true,
            status: true,
            totalAmount: true,
            createdAt: true,
          },
        },
      },
    }),
    prisma.customer.count({ where }),
  ])

  const ids = customers.map((customer) => customer.id)
  const totals = ids.length
    ? await prisma.order.groupBy({
        by: ['customerId'],
        where: { customerId: { in: ids }, status: ORDER_STATUS.SELESAI },
        _sum: { totalAmount: true },
        _count: { _all: true },
      })
    : []

  const totalMap = new Map(
    totals.map((row) => [
      row.customerId,
      { spent: row._sum.totalAmount ?? 0, completedOrders: row._count._all },
    ]),
  )

  return {
    items: customers.map((customer) => ({
      ...customer,
      lastOrder: customer.orders[0] ?? null,
      totalSpent: totalMap.get(customer.id)?.spent ?? 0,
      completedOrders: totalMap.get(customer.id)?.completedOrders ?? 0,
    })),
    meta: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  }
}

export async function getCustomerDetail(id) {
  const customer = await prisma.customer.findUnique({
    where: { id },
    include: {
      orders: {
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: { items: true, convertedTransaction: { select: { transactionNumber: true } } },
      },
      subscriptions: {
        orderBy: { createdAt: 'desc' },
        include: { product: { select: { id: true, name: true, price: true } } },
      },
    },
  })

  if (!customer) throw ApiError.notFound('Pelanggan tidak ditemukan.')

  return customer
}

export async function listOrders({
  page = 1,
  pageSize = 10,
  status,
  source,
  search,
  date,
  includeCompleted = false,
}) {
  // Pesanan yang sudah SELESAI & LUNAS berpindah ke halaman Transaksi sehingga
  // tidak memenuhi antrean Pesanan aktif kecuali diminta eksplisit.
  const hideSettledCompleted = !includeCompleted && status !== ORDER_STATUS.SELESAI
  const settledFilter = hideSettledCompleted
    ? {
        NOT: {
          status: ORDER_STATUS.SELESAI,
          paymentStatus: PAYMENT_STATUS.LUNAS,
        },
      }
    : {}

  const where = {
    ...settledFilter,
    ...(status ? { status } : {}),
    ...(source ? { source } : {}),
    ...(date
      ? {
          createdAt: {
            gte: new Date(`${date}T00:00:00+07:00`),
            lt: new Date(`${date}T23:59:59.999+07:00`),
          },
        }
      : {}),
    ...(search
      ? {
          OR: [
            { orderNumber: { contains: search.toUpperCase() } },
            { customerName: { contains: search, mode: 'insensitive' } },
            { customerPhone: { contains: search } },
          ],
        }
      : {}),
  }

  const countsWhere = includeCompleted
    ? undefined
    : {
        NOT: {
          status: ORDER_STATUS.SELESAI,
          paymentStatus: PAYMENT_STATUS.LUNAS,
        },
      }

  const [items, total, counts] = await Promise.all([
    prisma.order.findMany({
      where,
      include: orderListInclude,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.order.count({ where }),
    prisma.order.groupBy({
      by: ['status'],
      ...(countsWhere ? { where: countsWhere } : {}),
      _count: { _all: true },
    }),
  ])

  return {
    items: items.map(withoutAccessToken),
    meta: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
    counts: Object.fromEntries(counts.map((row) => [row.status, row._count._all])),
  }
}
