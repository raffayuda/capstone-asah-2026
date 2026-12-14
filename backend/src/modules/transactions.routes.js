import fs from 'node:fs'

import { Router } from 'express'
import { z } from 'zod'

import { env } from '../config/env.js'
import { requireAuth, requireRole } from '../lib/auth.js'
import { parseTransactionNotePhoto } from '../lib/ai/vision.js'
import { ApiError } from '../lib/errors.js'
import { asyncHandler } from '../lib/http.js'
import { createOrder } from '../lib/orders-service.js'
import { prisma } from '../lib/prisma.js'
import {
  buildTransactionItems,
  generateTransactionNumber,
  sumItems,
} from '../lib/transactions-service.js'
import {
  normalizePhoneNumber,
  normalizeVisionNoteEntries,
  parseTransactionNoteLines,
} from '../lib/transaction-note-parser.js'
import {
  readUploadedFileBuffer,
  resolveMediaFromSources,
  sendImageBuffer,
} from '../lib/media-helper.js'
import { proofAbsolutePath, uploadNotePhoto, uploadProof } from '../lib/upload.js'
import { validate } from '../lib/validate.js'
import { dayRangeToUtc, isValidDateKey, jakartaDateKey } from '../lib/datetime.js'

const router = Router()

const createSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().min(1).max(9999),
      }),
    )
    .min(1, 'Transaksi harus memiliki minimal satu item'),
  paymentMethod: z.enum(['TUNAI', 'NON_TUNAI']).default('TUNAI'),
  notes: z.string().max(500).nullish(),
  customerName: z.string().max(120).nullish(),
  customerPhone: z.string().max(30).nullish(),
  fulfillmentType: z.enum(['PICKUP', 'DELIVERY']).default('PICKUP'),
  address: z.string().max(300).nullish(),
  includeDeliveryFee: z.boolean().optional(),
  isSettled: z.boolean().default(true),
})

const batchCreateSchema = z.object({
  entries: z
    .array(createSchema)
    .min(1, 'Minimal satu entri harus disiapkan.')
    .max(50, 'Maksimal 50 entri dalam satu pengiriman.'),
})

const cancelSchema = z.object({
  reason: z.string().min(5).max(300),
})

const updateSchema = z
  .object({
    items: z
      .array(
        z.object({
          productId: z.string().min(1),
          quantity: z.number().int().min(1).max(9999),
        }),
      )
      .min(1, 'Transaksi harus memiliki minimal satu item')
      .optional(),
    paymentMethod: z.enum(['TUNAI', 'NON_TUNAI']).optional(),
    notes: z.string().max(500).nullish(),
    customerName: z.string().max(120).nullish(),
    customerPhone: z.string().max(30).nullish(),
    fulfillmentType: z.enum(['PICKUP', 'DELIVERY']).optional(),
    address: z.string().max(300).nullish(),
    includeDeliveryFee: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Tidak ada perubahan yang dikirim.',
  })

const verificationSchema = z.object({
  verificationStatus: z.enum(['UNVERIFIED', 'VERIFIED', 'REJECTED']),
  note: z.string().max(300).optional(),
})

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().max(64).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  status: z.enum(['SELESAI', 'DIBATALKAN']).optional(),
  paymentMethod: z.enum(['TUNAI', 'NON_TUNAI']).optional(),
  cashierId: z.string().optional(),
})

const detailInclude = {
  items: true,
  customer: { select: { id: true, name: true, phone: true, address: true } },
  cashier: { select: { id: true, name: true, username: true, role: true } },
  cancelledBy: { select: { id: true, name: true, username: true, role: true } },
  proof: {
    select: {
      id: true,
      transactionId: true,
      storageKey: true,
      originalFileName: true,
      mimeType: true,
      fileSize: true,
      uploadedById: true,
      uploadedAt: true,
      verificationStatus: true,
      verifiedAt: true,
      verifiedById: true,
      verificationNote: true,
      uploadedBy: { select: { id: true, name: true, username: true } },
      verifiedBy: { select: { id: true, name: true, username: true } },
    },
  },
}

function assertCanAccess(transaction, user) {
  if (user.role === 'OWNER') return
  if (transaction.cashierId !== user.id) {
    throw ApiError.forbidden('Transaksi ini bukan milik akun Anda.')
  }
}

async function loadTransaction(id) {
  const transaction = await prisma.transaction.findUnique({
    where: { id },
    include: detailInclude,
  })

  if (!transaction) {
    throw ApiError.notFound('Transaksi tidak ditemukan.')
  }

  return transaction
}

function parseValidatedPhone(rawValue) {
  const rawPhone = rawValue?.trim() || ''
  const customerPhone = rawPhone ? normalizePhoneNumber(rawPhone) : null

  if (customerPhone && (customerPhone.length < 9 || customerPhone.length > 15)) {
    throw ApiError.unprocessable('Nomor HP/WhatsApp harus terdiri dari 9 hingga 15 digit.')
  }

  return customerPhone
}

function appendDeliveryFeeItem(baseItems, includeFee) {
  if (!includeFee || env.ORDER_DELIVERY_FEE <= 0) {
    return baseItems
  }

  return [
    ...baseItems,
    {
      productId: null,
      productNameSnapshot: 'Ongkos kirim',
      unitPriceSnapshot: env.ORDER_DELIVERY_FEE,
      quantity: 1,
      subtotal: env.ORDER_DELIVERY_FEE,
    },
  ]
}

async function recordManualEntry({ payload, cashierId }) {
  const customerName = payload.customerName?.trim().slice(0, 120) || null
  const customerPhone = parseValidatedPhone(payload.customerPhone)

  const fulfillmentType = payload.fulfillmentType ?? 'PICKUP'
  const address =
    fulfillmentType === 'DELIVERY' ? payload.address?.trim().slice(0, 300) || null : null
  const applyDeliveryFee =
    fulfillmentType === 'DELIVERY' && (payload.includeDeliveryFee ?? true)
  const notes = payload.notes?.trim().slice(0, 500) || null
  const isSettled = payload.isSettled ?? true

  // Entri yang belum lunas / belum selesai masuk antrean Pesanan, bukan Transaksi.
  if (!isSettled) {
    const order = await createOrder({
      source: 'MANUAL',
      customerName,
      customerPhone: customerPhone || '',
      address,
      notes,
      items: payload.items,
      fulfillmentType,
      paymentMethod: payload.paymentMethod,
      createdById: cashierId,
      allowOptionalCustomerFields: true,
      includeDeliveryFee: applyDeliveryFee,
    })

    await prisma.auditLog.create({
      data: {
        actorId: cashierId,
        action: 'ORDER_CREATED_FROM_POS',
        entityType: 'Order',
        entityId: order.id,
        metadata: {
          orderNumber: order.orderNumber,
          totalAmount: order.totalAmount,
          fulfillmentType,
        },
      },
    })

    return { entryType: 'ORDER', order, transaction: null }
  }

  const catalogItems = await buildTransactionItems(payload.items)
  const items = appendDeliveryFeeItem(catalogItems, applyDeliveryFee)
  const totalAmount = sumItems(items)
  const now = new Date()
  const transactionNumber = await generateTransactionNumber(jakartaDateKey(now))

  const transaction = await prisma.$transaction(async (tx) => {
    const customer = customerPhone
      ? await tx.customer.upsert({
          where: { phone: customerPhone },
          update: {
            ...(customerName ? { name: customerName } : {}),
            ...(address ? { address } : {}),
          },
          create: {
            phone: customerPhone,
            name: customerName,
            address,
          },
        })
      : null

    const created = await tx.transaction.create({
      data: {
        transactionNumber,
        transactionAt: now,
        cashierId,
        customerId: customer?.id ?? null,
        customerName: customerName ?? customer?.name ?? null,
        customerPhone: customerPhone ?? null,
        fulfillmentType,
        address,
        paymentMethod: payload.paymentMethod,
        status: 'SELESAI',
        totalAmount,
        notes,
        items: { create: items },
      },
      include: detailInclude,
    })

    await tx.auditLog.create({
      data: {
        actorId: cashierId,
        action: 'TRANSACTION_CREATED',
        entityType: 'Transaction',
        entityId: created.id,
        metadata: { transactionNumber, totalAmount, customerName },
      },
    })

    return created
  })

  return { entryType: 'TRANSACTION', transaction, order: null }
}

export default router

router.get(
  '/transactions',
  requireAuth,
  validate(listSchema, 'query'),
  asyncHandler(async (req, res) => {
    const { page, pageSize, search, from, to, status, paymentMethod, cashierId } =
      req.query

    if ((from && !isValidDateKey(from)) || (to && !isValidDateKey(to))) {
      throw ApiError.badRequest('Format tanggal harus YYYY-MM-DD.')
    }

    const fromRange = from ? dayRangeToUtc(from) : null
    const toRange = to ? dayRangeToUtc(to) : null

    const where = {
      ...(req.auth.user.role === 'OWNER'
        ? cashierId
          ? { cashierId }
          : {}
        : { cashierId: req.auth.user.id }),
      ...(search
        ? {
            OR: [
              { transactionNumber: { startsWith: search.toUpperCase() } },
              { customerName: { contains: search, mode: 'insensitive' } },
              { customerPhone: { contains: search } },
            ],
          }
        : {}),
      ...(status ? { status } : {}),
      ...(paymentMethod ? { paymentMethod } : {}),
      ...(fromRange || toRange
        ? {
            transactionAt: {
              ...(fromRange ? { gte: fromRange.start } : {}),
              ...(toRange ? { lt: toRange.end } : {}),
            },
          }
        : {}),
    }

    const [items, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        include: detailInclude,
        orderBy: { transactionAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.transaction.count({ where }),
    ])

    res.json({
      data: {
        items,
        meta: {
          page,
          pageSize,
          total,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
        },
      },
    })
  }),
)

router.post(
  '/transactions/parse-notes',
  requireAuth,
  uploadNotePhoto,
  asyncHandler(async (req, res) => {
    const products = await prisma.product.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'asc' },
    })

    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : ''

    if (req.file) {
      const buffer = await readUploadedFileBuffer(req.file)
      if (!buffer || buffer.length === 0) {
        throw ApiError.badRequest('Berkas foto catatan tidak dapat dibaca.')
      }

      const mime = req.file.mimetype || 'image/jpeg'
      const base64DataUrl = `data:${mime};base64,${buffer.toString('base64')}`
      const vision = await parseTransactionNotePhoto({ base64DataUrl, products })

      if (!vision) {
        if (rawText) {
          const fallbackEntries = parseTransactionNoteLines(rawText, products)
          res.json({
            data: {
              entries: fallbackEntries,
              rawTranscript: rawText,
              model: null,
              source: 'TEXT',
            },
          })
          return
        }

        throw ApiError.serviceUnavailable(
          'Vision AI belum dapat membaca foto catatan saat ini. Pastikan Pengaturan Model AI aktif atau gunakan input teks cepat.',
        )
      }

      let entries = normalizeVisionNoteEntries(vision.rawEntries, products)
      if (entries.length === 0 && vision.rawTranscript) {
        entries = parseTransactionNoteLines(vision.rawTranscript, products)
      }

      res.json({
        data: {
          entries,
          rawTranscript: vision.rawTranscript,
          model: vision.model,
          source: 'VISION_PHOTO',
          isReadableNote: vision.isReadableNote,
        },
      })
      return
    }

    if (!rawText) {
      throw ApiError.badRequest('Unggah foto catatan atau ketik teks transaksi yang ingin dibaca.')
    }

    const entries = parseTransactionNoteLines(rawText, products)
    res.json({
      data: {
        entries,
        rawTranscript: rawText,
        model: null,
        source: 'TEXT',
      },
    })
  }),
)

router.post(
  '/transactions/batch',
  requireAuth,
  validate(batchCreateSchema),
  asyncHandler(async (req, res) => {
    const results = []
    const transactions = []
    const orders = []

    for (let index = 0; index < req.body.entries.length; index += 1) {
      const result = await recordManualEntry({
        payload: req.body.entries[index],
        cashierId: req.auth.user.id,
      })

      if (result.entryType === 'ORDER') {
        orders.push(result.order)
        results.push({ index, entryType: 'ORDER', record: result.order })
      } else {
        transactions.push(result.transaction)
        results.push({ index, entryType: 'TRANSACTION', record: result.transaction })
      }
    }

    res.status(201).json({
      data: {
        entries: results,
        transactions,
        orders,
        summary: {
          totalCount: results.length,
          transactionCount: transactions.length,
          orderCount: orders.length,
        },
      },
    })
  }),
)

router.post(
  '/transactions',
  requireAuth,
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const result = await recordManualEntry({
      payload: req.body,
      cashierId: req.auth.user.id,
    })

    if (result.entryType === 'ORDER') {
      res.status(201).json({
        data: { ...result.order, entryType: 'ORDER' },
      })
      return
    }

    res.status(201).json({
      data: { ...result.transaction, entryType: 'TRANSACTION' },
    })
  }),
)

router.get(
  '/transactions/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const transaction = await loadTransaction(req.params.id)
    assertCanAccess(transaction, req.auth.user)
    res.json({ data: transaction })
  }),
)

router.patch(
  '/transactions/:id',
  requireAuth,
  validate(updateSchema),
  asyncHandler(async (req, res) => {
    const existing = await loadTransaction(req.params.id)
    assertCanAccess(existing, req.auth.user)

    if (existing.status !== 'SELESAI') {
      throw ApiError.conflict('Transaksi yang sudah dibatalkan tidak dapat diubah.')
    }

    const fulfillmentType = req.body.fulfillmentType ?? existing.fulfillmentType
    const customerName =
      req.body.customerName !== undefined
        ? req.body.customerName?.trim().slice(0, 120) || null
        : existing.customerName
    const phoneProvided = req.body.customerPhone !== undefined
    const customerPhone = phoneProvided
      ? parseValidatedPhone(req.body.customerPhone)
      : existing.customerPhone
    const address =
      fulfillmentType === 'DELIVERY'
        ? (req.body.address !== undefined
            ? req.body.address?.trim().slice(0, 300) || null
            : existing.address)
        : null
    const paymentMethod = req.body.paymentMethod ?? existing.paymentMethod
    const notes =
      req.body.notes !== undefined
        ? req.body.notes?.trim().slice(0, 500) || null
        : existing.notes

    const shouldRebuildItems =
      req.body.items !== undefined ||
      req.body.fulfillmentType !== undefined ||
      req.body.includeDeliveryFee !== undefined

    let nextItems = null
    let totalAmount = existing.totalAmount

    if (shouldRebuildItems) {
      const baseItems =
        req.body.items !== undefined
          ? await buildTransactionItems(req.body.items)
          : existing.items
              .filter((item) => item.productId || item.productNameSnapshot !== 'Ongkos kirim')
              .map((item) => ({
                productId: item.productId,
                productNameSnapshot: item.productNameSnapshot,
                unitPriceSnapshot: item.unitPriceSnapshot,
                quantity: item.quantity,
                subtotal: item.subtotal,
              }))

      const hadFeeBefore = existing.items.some(
        (item) => !item.productId && item.productNameSnapshot === 'Ongkos kirim',
      )
      const shouldIncludeFee =
        fulfillmentType === 'DELIVERY' &&
        (req.body.includeDeliveryFee !== undefined
          ? req.body.includeDeliveryFee
          : existing.fulfillmentType === 'DELIVERY'
            ? hadFeeBefore
            : true)

      nextItems = appendDeliveryFeeItem(baseItems, shouldIncludeFee)
      totalAmount = sumItems(nextItems)
    }

    const updated = await prisma.$transaction(async (tx) => {
      let nextCustomerId = existing.customerId
      if (phoneProvided) {
        if (customerPhone) {
          const customer = await tx.customer.upsert({
            where: { phone: customerPhone },
            update: {
              ...(customerName ? { name: customerName } : {}),
              ...(address ? { address } : {}),
            },
            create: {
              phone: customerPhone,
              name: customerName,
              address,
            },
          })
          nextCustomerId = customer.id
        } else {
          nextCustomerId = null
        }
      }

      if (nextItems) {
        await tx.transactionItem.deleteMany({ where: { transactionId: existing.id } })
      }

      const saved = await tx.transaction.update({
        where: { id: existing.id },
        data: {
          customerId: nextCustomerId,
          customerName,
          customerPhone,
          fulfillmentType,
          address,
          paymentMethod,
          notes,
          totalAmount,
          ...(nextItems ? { items: { create: nextItems } } : {}),
        },
        include: detailInclude,
      })

      await tx.auditLog.create({
        data: {
          actorId: req.auth.user.id,
          action: 'TRANSACTION_UPDATED',
          entityType: 'Transaction',
          entityId: existing.id,
          metadata: {
            transactionNumber: existing.transactionNumber,
            totalAmount,
            paymentMethod,
          },
        },
      })

      return saved
    })

    res.json({ data: updated })
  }),
)

router.delete(
  '/transactions/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const existing = await loadTransaction(req.params.id)
    assertCanAccess(existing, req.auth.user)

    await prisma.$transaction(async (tx) => {
      await tx.order.updateMany({
        where: { convertedTransactionId: existing.id },
        data: { convertedTransactionId: null },
      })

      await tx.auditLog.create({
        data: {
          actorId: req.auth.user.id,
          action: 'TRANSACTION_DELETED',
          entityType: 'Transaction',
          entityId: existing.id,
          metadata: {
            transactionNumber: existing.transactionNumber,
            totalAmount: existing.totalAmount,
          },
        },
      })

      await tx.transaction.delete({ where: { id: existing.id } })
    })

    if (existing.proof?.storageKey) {
      fs.rmSync(proofAbsolutePath(existing.proof.storageKey), { force: true })
    }

    res.json({ data: { id: existing.id, deleted: true } })
  }),
)

router.post(
  '/transactions/:id/payment-proof',
  requireAuth,
  uploadProof,
  asyncHandler(async (req, res) => {
    const transaction = await loadTransaction(req.params.id)
    assertCanAccess(transaction, req.auth.user)

    if (!req.file) {
      throw ApiError.badRequest('Berkas bukti pembayaran wajib diunggah.')
    }

    if (transaction.status !== 'SELESAI') {
      fs.rmSync(proofAbsolutePath(req.file.filename), { force: true })
      throw ApiError.unprocessable('Transaksi yang dibatalkan tidak dapat menerima bukti.')
    }

    const imageBuffer = await readUploadedFileBuffer(req.file)

    const proofData = {
      storageKey: req.file.filename,
      originalFileName: req.file.originalname,
      mimeType: req.file.mimetype,
      fileSize: req.file.size,
      imageData: imageBuffer,
      uploadedById: req.auth.user.id,
      uploadedAt: new Date(),
      verificationStatus: 'UNVERIFIED',
      verifiedAt: null,
      verifiedById: null,
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (transaction.proof) {
        await tx.paymentProof.delete({ where: { transactionId: transaction.id } })
      }

      return tx.transaction.update({
        where: { id: transaction.id },
        data: { proof: { create: proofData } },
        include: detailInclude,
      })
    })

    if (transaction.proof?.storageKey && transaction.proof.storageKey !== 'contoh-bukti-tidak-tersedia') {
      fs.rmSync(proofAbsolutePath(transaction.proof.storageKey), { force: true })
    }

    res.status(201).json({ data: updated })
  }),
)

router.get(
  '/transactions/:id/proof',
  requireAuth,
  asyncHandler(async (req, res) => {
    const transaction = await loadTransaction(req.params.id)
    assertCanAccess(transaction, req.auth.user)

    const proof = transaction.proof

    if (!proof || proof.storageKey === 'contoh-bukti-tidak-tersedia') {
      throw ApiError.notFound('Bukti pembayaran belum tersedia.')
    }

    const stored = await prisma.paymentProof.findUnique({
      where: { transactionId: transaction.id },
      select: { imageData: true, storageKey: true, mimeType: true, originalFileName: true },
    })

    const absolutePath = stored?.storageKey ? proofAbsolutePath(stored.storageKey) : null
    const buffer = await resolveMediaFromSources({
      dbBuffer: stored?.imageData,
      diskPath: absolutePath,
      onRecover: (buf) =>
        prisma.paymentProof.update({
          where: { transactionId: transaction.id },
          data: { imageData: buf },
        }),
    })

    if (!buffer) {
      throw ApiError.notFound('Berkas bukti pembayaran tidak ditemukan pada penyimpanan.')
    }

    sendImageBuffer(res, {
      buffer,
      mimeType: stored?.mimeType || proof.mimeType,
      fileName: stored?.originalFileName || proof.originalFileName,
    })
  }),
)

router.post(
  '/transactions/:id/cancel',
  requireAuth,
  validate(cancelSchema),
  asyncHandler(async (req, res) => {
    const transaction = await loadTransaction(req.params.id)
    assertCanAccess(transaction, req.auth.user)

    if (transaction.status === 'DIBATALKAN') {
      throw ApiError.conflict('Transaksi sudah dibatalkan.')
    }

    const now = new Date()

    const updated = await prisma.$transaction([
      prisma.transaction.update({
        where: { id: transaction.id },
        data: {
          status: 'DIBATALKAN',
          cancelReason: req.body.reason.trim(),
          cancelledAt: now,
          cancelledById: req.auth.user.id,
        },
        include: detailInclude,
      }),
      prisma.auditLog.create({
        data: {
          actorId: req.auth.user.id,
          action: 'TRANSACTION_CANCELLED',
          entityType: 'Transaction',
          entityId: transaction.id,
          metadata: { reason: req.body.reason.trim() },
        },
      }),
    ])

    res.json({ data: updated[0] })
  }),
)

router.patch(
  '/transactions/:id/payment-verification',
  requireAuth,
  requireRole('OWNER'),
  validate(verificationSchema),
  asyncHandler(async (req, res) => {
    const transaction = await loadTransaction(req.params.id)

    if (!transaction.proof) {
      throw ApiError.unprocessable('Transaksi ini belum memiliki bukti pembayaran.')
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.paymentProof.update({
        where: { transactionId: transaction.id },
        data: {
          verificationStatus: req.body.verificationStatus,
          verifiedAt: new Date(),
          verifiedById: req.auth.user.id,
          verificationNote: req.body.note ?? null,
        },
      })

      await tx.auditLog.create({
        data: {
          actorId: req.auth.user.id,
          action: 'PROOF_VERIFICATION_UPDATED',
          entityType: 'PaymentProof',
          entityId: transaction.proof.id,
          metadata: { status: req.body.verificationStatus },
        },
      })

      return tx.transaction.findUnique({
        where: { id: transaction.id },
        include: detailInclude,
      })
    })

    res.json({ data: updated })
  }),
)

