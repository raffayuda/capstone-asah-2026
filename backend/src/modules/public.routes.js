import fs from 'node:fs'
import path from 'node:path'

import { Router } from 'express'
import { z } from 'zod'

import { env } from '../config/env.js'
import { respondToMessage } from '../lib/ai/chat.js'
import { isClassifierConfigured } from '../lib/ai/classifier.js'
import { listAiInteractions } from '../lib/ai/history.js'
import { isAiEnabled } from '../lib/ai/settings.js'
import { estimateDeliveryEta } from '../lib/delivery-eta-service.js'
import { ApiError } from '../lib/errors.js'
import { asyncHandler } from '../lib/http.js'
import { notifyOrderStatus } from '../lib/order-notify.js'
import {
  attachOrderProof,
  createOrder,
  createSubscription,
  getOrderForCustomer,
  normalizePhone,
  repeatOrder,
} from '../lib/orders-service.js'
import { prisma } from '../lib/prisma.js'
import {
  DEPOT_PROFILE_SELECT,
  getQrisPublicMeta,
  loadQrisAsset,
  serializeDepotProfile,
} from '../lib/qris.js'
import { handleSumopodEvent, startOrderPayment } from '../lib/payments/order-payments.js'
import { isSumopodConfigured, verifySumopodWebhook } from '../lib/payments/sumopod.js'
import { rateLimit } from '../lib/rate-limit.js'
import { proofAbsolutePath, uploadProof } from '../lib/upload.js'
import { validate } from '../lib/validate.js'

const router = Router()

const publicChatSchema = z.object({
  message: z.string().trim().min(1, 'Pesan tidak boleh kosong.').max(500, 'Pesan maksimal 500 karakter.'),
  sessionId: z.string().trim().max(100).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(1000),
      }),
    )
    .max(10)
    .optional(),
})

const publicOrderSchema = z.object({
  customerName: z.string().trim().min(2, 'Nama minimal 2 karakter.').max(120),
  customerPhone: z.string().trim().min(9, 'Nomor WhatsApp minimal 9 digit.').max(20),
  fulfillmentType: z.enum(['PICKUP', 'DELIVERY']),
  address: z.string().trim().max(300).nullish(),
  scheduledAt: z.string().trim().max(40).nullish(),
  paymentMethod: z.enum(['TUNAI', 'NON_TUNAI']).default('TUNAI'),
  notes: z.string().trim().max(500).nullish(),
  deliveryDistanceKm: z.coerce.number().min(0.2).max(50).nullish(),
  deliveryWeather: z.enum(['Clear', 'Rainy', 'Foggy', 'Windy', 'Snowy']).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.coerce.number().int().min(1).max(99),
      }),
    )
    .min(1, 'Pilih minimal satu layanan.')
    .max(20),
})

const etaSchema = z.object({
  distanceKm: z.coerce.number().min(0.2).max(50).default(3),
  weather: z.enum(['Clear', 'Rainy', 'Foggy', 'Windy', 'Snowy']).default('Clear'),
  trafficLevel: z.enum(['Low', 'Medium', 'High']).optional(),
  timeOfDay: z.enum(['Morning', 'Afternoon', 'Evening', 'Night']).optional(),
  vehicleType: z.enum(['Bike', 'Scooter', 'Car']).default('Scooter'),
  quantity: z.coerce.number().int().min(1).max(99).default(1),
  scheduledAt: z.string().trim().max(40).nullish(),
})

const lookupSchema = z.object({
  orderNumber: z.string().trim().min(8).max(40),
  customerPhone: z.string().trim().min(9).max(20),
})

const subscribeSchema = z.object({
  productId: z.string().min(1).optional(),
  quantity: z.coerce.number().int().min(1).max(99).optional(),
  intervalDays: z.coerce.number().int().min(1).max(90).default(7),
  fulfillmentType: z.enum(['PICKUP', 'DELIVERY']).optional(),
  address: z.string().trim().max(300).nullish(),
  notes: z.string().trim().max(300).nullish(),
})

/**
 * Akses halaman status pesanan memakai capability token pada query string.
 * Nomor pesanan saja tidak cukup, supaya data pelanggan tidak bisa ditebak.
 */
const requireOrderAccess = asyncHandler(async (req, res, next) => {
  const order = await prisma.order.findUnique({
    where: { orderNumber: req.params.orderNumber },
    include: { items: true },
  })

  if (!order || !req.query.token || order.accessToken !== String(req.query.token)) {
    throw ApiError.notFound('Pesanan tidak ditemukan atau tautan sudah tidak berlaku.')
  }

  req.order = order
  next()
})

router.get(
  '/products',
  asyncHandler(async (req, res) => {
    const items = await prisma.product.findMany({
      where: { isActive: true },
      select: { id: true, name: true, description: true, price: true, updatedAt: true },
      orderBy: { createdAt: 'asc' },
    })

    res.json({ data: items })
  }),
)

router.get(
  '/depot-profile',
  asyncHandler(async (req, res) => {
    const profile = await prisma.depotProfile.findUnique({
      where: { id: 'depot' },
      select: DEPOT_PROFILE_SELECT,
    })

    if (!profile || !profile.isPublishedOnWebsite) {
      res.json({ data: null })
      return
    }

    res.json({ data: serializeDepotProfile(profile) })
  }),
)

router.get(
  '/faqs',
  asyncHandler(async (req, res) => {
    const items = await prisma.faq.findMany({
      where: { isPublished: true },
      select: { id: true, question: true, answer: true },
      orderBy: { sortOrder: 'asc' },
    })

    res.json({ data: items })
  }),
)

// --- Pesanan publik -------------------------------------------------------
// Pelanggan tidak perlu akun. Setelah pesanan dibuat, tautan status memakai
// nomor pesanan + token acak (dikembalikan sekali di respons create).
router.get(
  '/order-config',
  asyncHandler(async (req, res) => {
    const qrisMeta = await getQrisPublicMeta()
    res.json({
      data: {
        deliveryFee: env.ORDER_DELIVERY_FEE,
        maxDaysAhead: env.ORDER_MAX_DAYS_AHEAD,
        fulfillmentTypes: ['PICKUP', 'DELIVERY'],
        paymentMethods: ['TUNAI', 'NON_TUNAI'],
        qrisEnabled: isSumopodConfigured(),
        paymentProvider: 'SUMOPOD',
        qrisMerchantName: qrisMeta.qrisMerchantName,
        qrisVersion: qrisMeta.qrisVersion,
        hasCustomQris: qrisMeta.hasCustomQris,
      },
    })
  }),
)

router.get(
  '/qris.png',
  asyncHandler(async (req, res) => {
    const asset = await loadQrisAsset()
    if (!asset?.buffer) {
      throw ApiError.notFound('QRIS statis belum diunggah.')
    }
    res.setHeader('Content-Type', asset.mimeType)
    res.setHeader('Cache-Control', 'no-cache, must-revalidate')
    res.send(asset.buffer)
  }),
)

router.post(
  '/delivery-eta',
  rateLimit({
    limit: env.PUBLIC_ORDER_RATE_LIMIT * 4,
    windowMs: env.PUBLIC_ORDER_RATE_WINDOW_MS,
  }),
  validate(etaSchema),
  asyncHandler(async (req, res) => {
    const eta = await estimateDeliveryEta(req.body)
    res.json({ data: eta })
  }),
)

router.post(
  '/orders/lookup',
  rateLimit({
    limit: env.PUBLIC_ORDER_RATE_LIMIT,
    windowMs: env.PUBLIC_ORDER_RATE_WINDOW_MS,
  }),
  validate(lookupSchema),
  asyncHandler(async (req, res) => {
    const orderNumber = req.body.orderNumber.trim().toUpperCase()
    const phone = normalizePhone(req.body.customerPhone)

    const order = await prisma.order.findUnique({
      where: { orderNumber },
      select: { orderNumber: true, accessToken: true, customerPhone: true },
    })

    if (!order || normalizePhone(order.customerPhone) !== phone) {
      throw ApiError.notFound(
        'Pesanan tidak ditemukan. Periksa nomor pesanan dan nomor WhatsApp yang dipakai saat memesan.',
      )
    }

    res.json({
      data: { orderNumber: order.orderNumber, accessToken: order.accessToken },
    })
  }),
)

router.post(
  '/orders',
  rateLimit({
    limit: env.PUBLIC_ORDER_RATE_LIMIT,
    windowMs: env.PUBLIC_ORDER_RATE_WINDOW_MS,
  }),
  validate(publicOrderSchema),
  asyncHandler(async (req, res) => {
    const order = await createOrder({ ...req.body, source: 'WEB' })

    // Best-effort: tautan status dikirim ke WhatsApp pelanggan agar tidak hilang
    // saat mereka menutup browser. Kegagalan pengiriman tidak membatalkan pesanan.
    await notifyOrderStatus(order.id)

    res.status(201).json({ data: order })
  }),
)

router.get(
  '/orders/:orderNumber',
  asyncHandler(async (req, res) => {
    const order = await getOrderForCustomer(
      req.params.orderNumber,
      req.query.token ? String(req.query.token) : '',
    )

    res.json({ data: order })
  }),
)

router.get(
  '/orders/:orderNumber/proof',
  requireOrderAccess,
  asyncHandler(async (req, res) => {
    const proof = await prisma.orderPaymentProof.findUnique({
      where: { orderId: req.order.id },
    })

    if (!proof) throw ApiError.notFound('Pesanan ini belum memiliki bukti pembayaran.')

    const absolutePath = proofAbsolutePath(proof.storageKey)
    if (!fs.existsSync(absolutePath)) {
      throw ApiError.notFound('Berkas bukti pembayaran tidak ditemukan pada penyimpanan.')
    }

    res.setHeader('Content-Type', proof.mimeType || 'application/octet-stream')
    res.setHeader('Content-Disposition', 'inline')
    res.sendFile(absolutePath)
  }),
)

router.post(
  '/orders/:orderNumber/proof',
  rateLimit({
    limit: env.PUBLIC_PROOF_RATE_LIMIT,
    windowMs: env.PUBLIC_PROOF_RATE_WINDOW_MS,
  }),
  requireOrderAccess,
  uploadProof,
  asyncHandler(async (req, res) => {
    await attachOrderProof({ orderId: req.order.id, file: req.file })

    const order = await getOrderForCustomer(
      req.params.orderNumber,
      String(req.query.token),
    )

    res.status(201).json({ data: order })
  }),
)

router.post(
  '/orders/:orderNumber/repeat',
  rateLimit({
    limit: env.PUBLIC_ORDER_RATE_LIMIT,
    windowMs: env.PUBLIC_ORDER_RATE_WINDOW_MS,
  }),
  requireOrderAccess,
  asyncHandler(async (req, res) => {
    const order = await repeatOrder({ order: req.order, source: 'WEB' })
    await notifyOrderStatus(order.id)
    res.status(201).json({ data: order })
  }),
)

router.post(
  '/orders/:orderNumber/subscribe',
  rateLimit({
    limit: env.PUBLIC_ORDER_RATE_LIMIT,
    windowMs: env.PUBLIC_ORDER_RATE_WINDOW_MS,
  }),
  requireOrderAccess,
  validate(subscribeSchema),
  asyncHandler(async (req, res) => {
    const firstItem = req.order.items.find((item) => item.productId)
    const productId = req.body.productId ?? firstItem?.productId

    if (!productId) {
      throw ApiError.unprocessable('Pesanan ini tidak memiliki layanan yang bisa dijadikan langganan.')
    }

    const quantity =
      req.body.quantity ??
      req.order.items.find((item) => item.productId === productId)?.quantity ??
      1

    const customer = req.order.customerId
      ? { id: req.order.customerId }
      : await prisma.customer.upsert({
          where: { phone: normalizePhone(req.order.customerPhone) },
          update: {},
          create: {
            phone: normalizePhone(req.order.customerPhone),
            name: req.order.customerName,
          },
        })

    const subscription = await createSubscription({
      customerId: customer.id,
      productId,
      quantity,
      intervalDays: req.body.intervalDays,
      address: req.body.address ?? req.order.address,
      fulfillmentType: req.body.fulfillmentType ?? req.order.fulfillmentType,
      notes: req.body.notes,
    })

    res.status(201).json({ data: subscription })
  }),
)

// --- Pembayaran QRIS (SumoPod) -------------------------------------------
// Pelanggan membuat tautan pembayaran dari halaman status. Status pesanan
// berubah otomatis lewat webhook, bukan lewat polling dari browser.
router.post(
  '/orders/:orderNumber/pay',
  rateLimit({
    limit: env.PUBLIC_ORDER_RATE_LIMIT,
    windowMs: env.PUBLIC_ORDER_RATE_WINDOW_MS,
  }),
  requireOrderAccess,
  asyncHandler(async (req, res) => {
    const result = await startOrderPayment(req.order.id)
    res.status(result.reused ? 200 : 201).json({ data: result })
  }),
)

router.post(
  '/payments/sumopod/webhook',
  asyncHandler(async (req, res) => {
    if (!verifySumopodWebhook({ headers: req.headers, rawBody: req.rawBody })) {
      throw ApiError.unauthorized('Webhook pembayaran tidak valid.')
    }

    const eventType = req.body?.event_type || req.body?.type
    const data = req.body?.data || req.body

    const result = await handleSumopodEvent({
      eventType,
      data,
    })

    res.status(200).json({ received: true, ...result })
  }),
)

// --- Chatbot publik (pelanggan) -------------------------------------------
// Tidak memerlukan login, dibatasi rate per IP. Tidak ada data transaksi atau
// bukti pembayaran yang pernah dikirim ke model generatif.
router.get(
  '/ai/status',
  asyncHandler(async (req, res) => {
    res.json({
      data: {
        engine: 'langgraph',
        enabled: isAiEnabled(),
        classifierConfigured: isClassifierConfigured(),
        ragEnabled: env.RAG_ENABLED,
      },
    })
  }),
)

router.get(
  '/ai/history',
  asyncHandler(async (req, res) => {
    const sessionId = String(req.query.sessionId ?? '').trim()
    if (sessionId.length < 8) {
      res.json({ data: { items: [] } })
      return
    }
    const items = await listAiInteractions({
      channel: 'WEB_PUBLIC',
      sessionId,
      limit: 20,
    })
    res.json({ data: { items: [...items].reverse() } })
  }),
)

router.post(
  '/ai/chat',
  rateLimit({
    limit: env.PUBLIC_CHAT_RATE_LIMIT,
    windowMs: env.PUBLIC_CHAT_RATE_WINDOW_MS,
  }),
  validate(publicChatSchema),
  asyncHandler(async (req, res) => {
    const result = await respondToMessage({
      text: req.body.message,
      history: req.body.history,
      context: {
        channel: 'WEB_PUBLIC',
        sessionId: req.body.sessionId || null,
      },
    })

    res.json({ data: result })
  }),
)

export default router
