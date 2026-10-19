import crypto from 'node:crypto'
import fs from 'node:fs'

import { Router } from 'express'
import { z } from 'zod'

import { env } from '../config/env.js'
import { requireAuth } from '../lib/auth.js'
import { ApiError } from '../lib/errors.js'
import { asyncHandler } from '../lib/http.js'
import { prisma } from '../lib/prisma.js'
import {
  buildTransactionItems,
  generateOrderNumber,
  generateTransactionNumber,
  sumItems,
} from '../lib/transactions-service.js'
import { validate } from '../lib/validate.js'
import { handleInboundMessage, whatsappMediaPath } from '../lib/whatsapp/bot.js'
import { isWhatsappConfigured, isWhatsappEnabled, sendWhatsappMessage } from '../lib/whatsapp/fonnte.js'
import { jakartaDateKey } from '../lib/datetime.js'

const router = Router()

const ORDER_STATUSES = ['BARU', 'DIKONFIRMASI', 'DIPROSES', 'SELESAI', 'DIBATALKAN']

const orderItems = z
  .array(
    z.object({
      productId: z.string().min(1),
      quantity: z.number().int().min(1).max(9999),
    }),
  )
  .max(50)

const createOrderSchema = z.object({
  customerPhone: z.string().trim().min(6).max(25),
  customerName: z.string().trim().max(120).nullish(),
  address: z.string().trim().max(300).nullish(),
  notes: z.string().trim().max(1000).nullish(),
  paymentMethod: z.enum(['TUNAI', 'NON_TUNAI']).nullish(),
  items: orderItems.optional(),
})

const updateOrderSchema = z.object({
  customerName: z.string().trim().max(120).nullish(),
  address: z.string().trim().max(300).nullish(),
  notes: z.string().trim().max(1000).nullish(),
  paymentMethod: z.enum(['TUNAI', 'NON_TUNAI']).nullish(),
  status: z.enum(ORDER_STATUSES).optional(),
  items: orderItems.optional(),
})

const convertSchema = z.object({
  paymentMethod: z.enum(['TUNAI', 'NON_TUNAI']).optional(),
  notes: z.string().max(500).nullish(),
})

const cancelSchema = z.object({
  reason: z.string().trim().min(5).max(300),
})

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  status: z.enum(ORDER_STATUSES).optional(),
  search: z.string().max(64).optional(),
})

const messageListSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sender: z.string().max(25).optional(),
  direction: z.enum(['IN', 'OUT']).optional(),
})

const sendSchema = z.object({
  target: z.string().trim().min(6).max(25),
  message: z.string().trim().min(1).max(2000),
})

const listInclude = {
  items: true,
  _count: { select: { messages: true } },
}

const detailInclude = {
  items: true,
  convertedTransaction: {
    select: { id: true, transactionNumber: true, totalAmount: true, status: true },
  },
  messages: { orderBy: { createdAt: 'asc' }, take: 100 },
}

function timingSafeEqual(a, b) {
  const bufferA = Buffer.from(String(a))
  const bufferB = Buffer.from(String(b))
  if (bufferA.length !== bufferB.length) return false
  return crypto.timingSafeEqual(bufferA, bufferB)
}

function isWebhookTokenValid(query) {
  const secret = env.WA_WEBHOOK_SECRET?.trim()
  if (!secret) return false
  return timingSafeEqual(query?.token ?? '', secret)
}

/**
 * Fonnte menampilkan catatan "Webhook url must allow POST and GET method" pada
 * halaman Device. Sebagian akun masih melakukan pemeriksaan via GET sebelum
 * mengirim pesan. Handler ini menjawab pemeriksaan tersebut tanpa efek samping
 * (tidak ada pesan yang diproses), supaya webhook tidak ditolak di sisi Fonnte.
 */
router.get('/whatsapp/webhook', (req, res) => {
  if (!env.WA_WEBHOOK_SECRET?.trim()) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint tidak tersedia.' } })
    return
  }

  if (!isWebhookTokenValid(req.query)) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Token webhook tidak valid.' } })
    return
  }

  res.status(200).json({ status: true, message: 'Webhook siap menerima pesan.' })
})

/**
 * Webhook Fonnte. Fonnte TIDAK menyediakan signature, jadi pemanggil
 * diverifikasi lewat rahasia pada query string. Balasan 200 dikirim lebih dulu
 * (Fonnte mengulang kirim bila bukan 200), pemrosesan dilakukan setelahnya.
 */
router.post('/whatsapp/webhook', async (req, res) => {
  const secret = env.WA_WEBHOOK_SECRET?.trim()

  if (!secret) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint tidak tersedia.' } })
    return
  }

  if (!isWebhookTokenValid(req.query)) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Token webhook tidak valid.' } })
    return
  }

  const payload = req.body && typeof req.body === 'object' ? req.body : {}

  // Diproses SEBELUM membalas agar aman di platform serverless: fungsi dapat
  // dibekukan tepat setelah respons dikirim. Dengan mode aturan, pemrosesan
  // hanya butuh query database sehingga tetap cepat. Percobaan ulang Fonnte
  // tetap tidak menghasilkan balasan ganda karena ada kunci deduplikasi.
  try {
    await handleInboundMessage(payload)
  } catch (error) {
    console.error('[wa] gagal memproses pesan masuk:', error?.message)
  }

  res.status(200).json({ status: true })
})

router.get(
  '/whatsapp/status',
  requireAuth,
  asyncHandler(async (req, res) => {
    const [orderCount, pendingCount, messageCount] = await Promise.all([
      prisma.order.count(),
      prisma.order.count({ where: { status: 'BARU' } }),
      prisma.whatsappMessage.count(),
    ])

    res.json({
      data: {
        configured: isWhatsappConfigured(),
        botEnabled: isWhatsappEnabled(),
        autoOrder: env.WA_AUTO_ORDER,
        webhookReady: Boolean(env.WA_WEBHOOK_SECRET?.trim()),
        device: env.WA_DEVICE ?? null,
        stats: { orders: orderCount, pendingOrders: pendingCount, messages: messageCount },
      },
    })
  }),
)

router.get(
  '/whatsapp/orders',
  requireAuth,
  validate(listSchema, 'query'),
  asyncHandler(async (req, res) => {
    const { page, pageSize, status, search } = req.query

    const where = {
      ...(status ? { status } : {}),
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

    const [items, total] = await Promise.all([
      prisma.order.findMany({
        where,
        include: listInclude,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.order.count({ where }),
    ])

    res.json({
      data: {
        items,
        meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
      },
    })
  }),
)

router.post(
  '/whatsapp/orders',
  requireAuth,
  validate(createOrderSchema),
  asyncHandler(async (req, res) => {
    const items = req.body.items?.length ? await buildTransactionItems(req.body.items) : []

    const order = await prisma.order.create({
      data: {
        orderNumber: await generateOrderNumber(),
        source: 'MANUAL',
        status: 'BARU',
        customerPhone: req.body.customerPhone,
        customerName: req.body.customerName ?? null,
        address: req.body.address ?? null,
        notes: req.body.notes ?? null,
        paymentMethod: req.body.paymentMethod ?? null,
        totalAmount: items.length ? sumItems(items) : null,
        createdById: req.auth.user.id,
        items: items.length ? { create: items } : undefined,
      },
      include: detailInclude,
    })

    res.status(201).json({ data: order })
  }),
)

router.get(
  '/whatsapp/orders/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: detailInclude,
    })

    if (!order) throw ApiError.notFound('Pesanan tidak ditemukan.')

    res.json({ data: order })
  }),
)

router.patch(
  '/whatsapp/orders/:id',
  requireAuth,
  validate(updateOrderSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: { items: true },
    })

    if (!existing) throw ApiError.notFound('Pesanan tidak ditemukan.')

    if (existing.convertedTransactionId) {
      throw ApiError.conflict('Pesanan ini sudah menjadi transaksi dan tidak dapat diubah.')
    }

    let parsedItems
    if (req.body.items !== undefined) {
      parsedItems = req.body.items.length ? await buildTransactionItems(req.body.items) : []
    }

    const order = await prisma.$transaction(async (tx) => {
      let totalAmount

      if (parsedItems !== undefined) {
        await tx.orderItem.deleteMany({ where: { orderId: existing.id } })

        if (parsedItems.length) {
          await tx.orderItem.createMany({
            data: parsedItems.map((item) => ({ ...item, orderId: existing.id })),
          })
        }

        totalAmount = parsedItems.length
          ? parsedItems.reduce((sum, item) => sum + item.subtotal, 0)
          : null
      }

      return tx.order.update({
        where: { id: existing.id },
        data: {
          ...(req.body.customerName !== undefined ? { customerName: req.body.customerName } : {}),
          ...(req.body.address !== undefined ? { address: req.body.address } : {}),
          ...(req.body.notes !== undefined ? { notes: req.body.notes } : {}),
          ...(req.body.paymentMethod !== undefined ? { paymentMethod: req.body.paymentMethod } : {}),
          ...(req.body.status !== undefined ? { status: req.body.status } : {}),
          ...(parsedItems !== undefined ? { totalAmount } : {}),
        },
        include: detailInclude,
      })
    })

    res.json({ data: order })
  }),
)

router.post(
  '/whatsapp/orders/:id/convert',
  requireAuth,
  validate(convertSchema),
  asyncHandler(async (req, res) => {
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: { items: true },
    })

    if (!order) throw ApiError.notFound('Pesanan tidak ditemukan.')

    if (order.convertedTransactionId) {
      throw ApiError.conflict('Pesanan ini sudah dikonversi menjadi transaksi.')
    }

    if (order.status === 'DIBATALKAN') {
      throw ApiError.unprocessable('Pesanan yang dibatalkan tidak dapat dikonversi.')
    }

    const usableItems = order.items.filter((item) => item.productId)
    if (order.items.length === 0 || usableItems.length !== order.items.length) {
      throw ApiError.unprocessable(
        'Semua item pesanan harus memakai produk dari katalog sebelum dikonversi. Lengkapi item terlebih dahulu.',
      )
    }

    const paymentMethod = req.body.paymentMethod ?? order.paymentMethod
    if (!paymentMethod) {
      throw ApiError.unprocessable('Metode pembayaran pesanan belum ditentukan.')
    }

    const items = await buildTransactionItems(
      usableItems.map((item) => ({ productId: item.productId, quantity: item.quantity })),
    )
    const totalAmount = sumItems(items)
    const now = new Date()
    const transactionNumber = await generateTransactionNumber(jakartaDateKey(now))

    const result = await prisma.$transaction(async (tx) => {
      const transaction = await tx.transaction.create({
        data: {
          transactionNumber,
          transactionAt: now,
          cashierId: req.auth.user.id,
          paymentMethod,
          status: 'SELESAI',
          totalAmount,
          notes: req.body.notes?.trim() || order.notes || null,
          items: { create: items },
        },
      })

      const updatedOrder = await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'SELESAI',
          paymentMethod,
          totalAmount,
          confirmedAt: now,
          confirmedById: req.auth.user.id,
          convertedTransactionId: transaction.id,
        },
      })

      await tx.auditLog.create({
        data: {
          actorId: req.auth.user.id,
          action: 'ORDER_CONVERTED',
          entityType: 'Order',
          entityId: order.id,
          metadata: { transactionNumber, totalAmount },
        },
      })

      return { order: updatedOrder, transaction }
    })

    res.status(201).json({ data: result })
  }),
)

router.post(
  '/whatsapp/orders/:id/cancel',
  requireAuth,
  validate(cancelSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.order.findUnique({ where: { id: req.params.id } })

    if (!existing) throw ApiError.notFound('Pesanan tidak ditemukan.')

    if (existing.convertedTransactionId) {
      throw ApiError.conflict('Pesanan ini sudah menjadi transaksi dan tidak dapat dibatalkan.')
    }

    if (existing.status === 'DIBATALKAN') {
      throw ApiError.conflict('Pesanan sudah dibatalkan.')
    }

    const order = await prisma.order.update({
      where: { id: existing.id },
      data: {
        status: 'DIBATALKAN',
        cancelReason: req.body.reason,
        cancelledAt: new Date(),
      },
      include: detailInclude,
    })

    res.json({ data: order })
  }),
)

router.get(
  '/whatsapp/messages',
  requireAuth,
  validate(messageListSchema, 'query'),
  asyncHandler(async (req, res) => {
    const { page, pageSize, sender, direction } = req.query

    const where = {
      ...(sender ? { sender: { contains: sender } } : {}),
      ...(direction ? { direction } : {}),
    }

    const [items, total] = await Promise.all([
      prisma.whatsappMessage.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.whatsappMessage.count({ where }),
    ])

    res.json({
      data: {
        items,
        meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
      },
    })
  }),
)

router.get(
  '/whatsapp/messages/:id/media',
  requireAuth,
  asyncHandler(async (req, res) => {
    const message = await prisma.whatsappMessage.findUnique({
      where: { id: req.params.id },
      select: { mediaStorageKey: true, mediaMimeType: true },
    })

    if (!message?.mediaStorageKey) {
      throw ApiError.notFound('Lampiran tidak tersedia.')
    }

    const absolutePath = whatsappMediaPath(message.mediaStorageKey)
    if (!fs.existsSync(absolutePath)) {
      throw ApiError.notFound('Berkas lampiran tidak ditemukan pada penyimpanan.')
    }

    res.setHeader('Content-Type', message.mediaMimeType || 'application/octet-stream')
    res.setHeader('Content-Disposition', 'inline')
    res.sendFile(absolutePath)
  }),
)

router.post(
  '/whatsapp/send',
  requireAuth,
  validate(sendSchema),
  asyncHandler(async (req, res) => {
    await sendWhatsappMessage({
      target: req.body.target,
      message: req.body.message,
    })

    const message = await prisma.whatsappMessage.create({
      data: {
        direction: 'OUT',
        sender: req.body.target,
        body: req.body.message,
        contactName: req.auth.user.name,
      },
    })

    res.status(201).json({ data: message })
  }),
)

export default router
