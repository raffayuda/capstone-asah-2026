import fs from 'node:fs'

import { Router } from 'express'
import { z } from 'zod'

import { requireAuth, requireRole } from '../lib/auth.js'
import { ApiError } from '../lib/errors.js'
import { asyncHandler } from '../lib/http.js'
import { prisma } from '../lib/prisma.js'
import {
  buildTransactionItems,
  generateTransactionNumber,
  sumItems,
} from '../lib/transactions-service.js'
import {
  readUploadedFileBuffer,
  resolveMediaFromSources,
  sendImageBuffer,
} from '../lib/media-helper.js'
import { proofAbsolutePath, uploadProof } from '../lib/upload.js'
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
  paymentMethod: z.enum(['TUNAI', 'NON_TUNAI']),
  notes: z.string().max(500).nullish(),
})

const cancelSchema = z.object({
  reason: z.string().min(5).max(300),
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
        ? { transactionNumber: { startsWith: search.toUpperCase() } }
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
  '/transactions',
  requireAuth,
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const items = await buildTransactionItems(req.body.items)
    const totalAmount = sumItems(items)
    const now = new Date()
    const transactionNumber = await generateTransactionNumber(jakartaDateKey(now))

    const transaction = await prisma.transaction.create({
      data: {
        transactionNumber,
        transactionAt: now,
        cashierId: req.auth.user.id,
        paymentMethod: req.body.paymentMethod,
        status: 'SELESAI',
        totalAmount,
        notes: req.body.notes?.trim() || null,
        items: { create: items },
      },
      include: detailInclude,
    })

    await prisma.auditLog.create({
      data: {
        actorId: req.auth.user.id,
        action: 'TRANSACTION_CREATED',
        entityType: 'Transaction',
        entityId: transaction.id,
        metadata: { transactionNumber, totalAmount },
      },
    })

    res.status(201).json({ data: transaction })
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

    if (transaction.paymentMethod !== 'NON_TUNAI') {
      fs.rmSync(proofAbsolutePath(req.file.filename), { force: true })
      throw ApiError.unprocessable('Bukti pembayaran hanya untuk transaksi non-tunai.')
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

