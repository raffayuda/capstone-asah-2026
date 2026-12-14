import { Router } from 'express'
import { z } from 'zod'

import { requireAuth, requireRole } from '../lib/auth.js'
import { ApiError } from '../lib/errors.js'
import { asyncHandler } from '../lib/http.js'
import { resolveOrderProofBuffer, sendImageBuffer } from '../lib/media-helper.js'
import { notifyOrderStatus } from '../lib/order-notify.js'
import {
  ORDER_STATUS,
  ORDER_STATUS_VALUES,
  PROOF_VERIFICATION,
} from '../lib/order-status.js'
import {
  analyzeAndAnnotateOrderProof,
  attachOrderProof,
  cancelOrder,
  completeOrder,
  createSubscription,
  deleteOrder,
  getCustomerDetail,
  getOrderById,
  listCustomers,
  listOrders,
  repeatOrder,
  runSubscription,
  updateOrder,
  updateOrderStatus,
  verifyOrderProof,
} from '../lib/orders-service.js'
import { prisma } from '../lib/prisma.js'
import { startOrderPayment } from '../lib/payments/order-payments.js'
import { proofAbsolutePath, uploadProof } from '../lib/upload.js'
import { validate } from '../lib/validate.js'

const router = Router()

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  status: z.enum(ORDER_STATUS_VALUES).optional(),
  source: z.enum(['WEB', 'WHATSAPP', 'TELEGRAM', 'MANUAL', 'LANGGANAN']).optional(),
  search: z.string().max(64).optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
})

const statusSchema = z.object({
  status: z.enum(ORDER_STATUS_VALUES),
  note: z.string().max(300).optional(),
})

const updateOrderSchema = z
  .object({
    customerName: z.string().trim().max(120).nullish(),
    customerPhone: z.string().trim().max(30).nullish(),
    fulfillmentType: z.enum(['PICKUP', 'DELIVERY']).optional(),
    address: z.string().trim().max(300).nullish(),
    includeDeliveryFee: z.boolean().optional(),
    paymentMethod: z.enum(['TUNAI', 'NON_TUNAI']).nullish(),
    notes: z.string().trim().max(1000).nullish(),
    items: z
      .array(
        z.object({
          productId: z.string().min(1),
          quantity: z.number().int().min(1).max(9999),
        }),
      )
      .min(1, 'Pesanan harus berisi minimal satu item')
      .optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Tidak ada perubahan yang dikirim.',
  })

const completeSchema = z.object({
  paymentMethod: z.enum(['TUNAI', 'NON_TUNAI']).optional(),
  notes: z.string().max(300).nullish(),
  markPaid: z.boolean().optional(),
})

const cancelSchema = z.object({
  reason: z.string().trim().min(5).max(300),
})

const verifySchema = z.object({
  decision: z.enum([PROOF_VERIFICATION.VERIFIED, PROOF_VERIFICATION.REJECTED]),
  note: z.string().max(300).nullish(),
})

const customerListSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().max(64).optional(),
})

const subscriptionSchema = z.object({
  customerId: z.string().min(1),
  productId: z.string().min(1),
  quantity: z.coerce.number().int().min(1).max(999).default(1),
  intervalDays: z.coerce.number().int().min(1).max(90).default(7),
  nextRunAt: z.string().datetime().optional(),
  address: z.string().max(300).nullish(),
  fulfillmentType: z.enum(['PICKUP', 'DELIVERY']).default('DELIVERY'),
  notes: z.string().max(300).nullish(),
})

const subscriptionUpdateSchema = z.object({
  isActive: z.boolean().optional(),
  intervalDays: z.coerce.number().int().min(1).max(90).optional(),
  nextRunAt: z.string().datetime().optional(),
})

router.get(
  '/orders/summary',
  requireAuth,
  asyncHandler(async (req, res) => {
    const startOfToday = new Date()
    startOfToday.setHours(0, 0, 0, 0)

    const [counts, todayOrders, waitingProof, flaggedProof, subscriptionDue] = await Promise.all([
      prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.order.count({ where: { createdAt: { gte: startOfToday } } }),
      prisma.order.count({
        where: { proof: { is: { verificationStatus: PROOF_VERIFICATION.UNVERIFIED } } },
      }),
      prisma.order.count({
        where: {
          status: { notIn: [ORDER_STATUS.SELESAI, ORDER_STATUS.DIBATALKAN] },
          proof: {
            is: {
              verificationStatus: PROOF_VERIFICATION.UNVERIFIED,
              OR: [
                { note: { contains: 'BUKAN STRUK' } },
                { note: { contains: 'NOMINAL BEDA' } },
              ],
            },
          },
        },
      }),
      prisma.subscription.count({
        where: { isActive: true, nextRunAt: { lte: new Date() } },
      }),
    ])

    res.json({
      data: {
        counts: Object.fromEntries(counts.map((row) => [row.status, row._count._all])),
        todayOrders,
        waitingProof,
        flaggedProof,
        subscriptionDue,
      },
    })
  }),
)

router.get(
  '/orders',
  requireAuth,
  validate(listSchema, 'query'),
  asyncHandler(async (req, res) => {
    const data = await listOrders(req.query)
    res.json({ data })
  }),
)

router.get(
  '/orders/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ data: await getOrderById(req.params.id) })
  }),
)

router.patch(
  '/orders/:id',
  requireAuth,
  validate(updateOrderSchema),
  asyncHandler(async (req, res) => {
    const data = await updateOrder({
      orderId: req.params.id,
      data: req.body,
      actor: req.auth,
    })

    res.json({ data })
  }),
)

router.delete(
  '/orders/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = await deleteOrder({
      orderId: req.params.id,
      actor: req.auth,
    })

    res.json({ data })
  }),
)

router.patch(
  '/orders/:id/status',
  requireAuth,
  validate(statusSchema),
  asyncHandler(async (req, res) => {
    const data = await updateOrderStatus({
      orderId: req.params.id,
      status: req.body.status,
      note: req.body.note,
      actor: req.auth,
    })

    await notifyOrderStatus(data.id)

    res.json({ data })
  }),
)

router.post(
  '/orders/:id/complete',
  requireAuth,
  validate(completeSchema),
  asyncHandler(async (req, res) => {
    const data = await completeOrder({
      orderId: req.params.id,
      actor: req.auth,
      paymentMethod: req.body.paymentMethod,
      notes: req.body.notes,
      markPaid: req.body.markPaid ?? false,
    })

    await notifyOrderStatus(data.order.id)

    res.status(201).json({ data })
  }),
)

router.post(
  '/orders/:id/cancel',
  requireAuth,
  validate(cancelSchema),
  asyncHandler(async (req, res) => {
    const data = await cancelOrder({
      orderId: req.params.id,
      reason: req.body.reason,
      actor: req.auth,
    })

    await notifyOrderStatus(data.id)

    res.json({ data })
  }),
)

router.post(
  '/orders/:id/repeat',
  requireAuth,
  asyncHandler(async (req, res) => {
    const order = await getOrderById(req.params.id)
    const data = await repeatOrder({ order, source: 'MANUAL', actor: req.auth })

    await notifyOrderStatus(data.id)

    res.status(201).json({ data })
  }),
)

router.post(
  '/orders/:id/pay',
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await startOrderPayment(req.params.id)
    res.status(result.reused ? 200 : 201).json({ data: result })
  }),
)

router.get(
  '/orders/:id/proof',
  requireAuth,
  asyncHandler(async (req, res) => {
    const proof = await prisma.orderPaymentProof.findUnique({
      where: { orderId: req.params.id },
    })

    if (!proof) throw ApiError.notFound('Pesanan ini belum memiliki bukti pembayaran.')

    const proofDiskPath = proof.storageKey ? proofAbsolutePath(proof.storageKey) : null
    const buffer = await resolveOrderProofBuffer({
      orderId: req.params.id,
      proof,
      proofDiskPath,
    })

    if (!buffer) {
      throw ApiError.notFound('Berkas bukti pembayaran tidak ditemukan pada penyimpanan.')
    }

    sendImageBuffer(res, {
      buffer,
      mimeType: proof.mimeType,
      fileName: proof.originalFileName,
    })
  }),
)

router.post(
  '/orders/:id/proof',
  requireAuth,
  uploadProof,
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw ApiError.badRequest('Berkas bukti pembayaran wajib diunggah.')
    }
    const proof = await attachOrderProof({ orderId: req.params.id, file: req.file })
    res.status(201).json({ data: proof })
  }),
)

router.post(
  '/orders/:id/proof/analyze',
  requireAuth,
  asyncHandler(async (req, res) => {
    const analysis = await analyzeAndAnnotateOrderProof({ orderId: req.params.id })
    const proof = await prisma.orderPaymentProof.findUnique({
      where: { orderId: req.params.id },
      select: {
        id: true,
        orderId: true,
        originalFileName: true,
        mimeType: true,
        fileSize: true,
        uploadedAt: true,
        verificationStatus: true,
        verifiedAt: true,
        note: true,
      },
    })
    res.json({ data: { analysis, proof } })
  }),
)

router.post(
  '/orders/:id/proof/verify',
  requireAuth,
  requireRole('OWNER'),
  validate(verifySchema),
  asyncHandler(async (req, res) => {
    const data = await verifyOrderProof({
      orderId: req.params.id,
      decision: req.body.decision,
      note: req.body.note,
      actor: req.auth,
    })

    res.json({ data })
  }),
)

router.get(
  '/customers',
  requireAuth,
  validate(customerListSchema, 'query'),
  asyncHandler(async (req, res) => {
    const data = await listCustomers(req.query)
    res.json({ data })
  }),
)

router.get(
  '/customers/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ data: await getCustomerDetail(req.params.id) })
  }),
)

router.get(
  '/subscriptions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const items = await prisma.subscription.findMany({
      orderBy: [{ isActive: 'desc' }, { nextRunAt: 'asc' }],
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        product: { select: { id: true, name: true, price: true } },
      },
    })

    res.json({ data: { items } })
  }),
)

router.post(
  '/subscriptions',
  requireAuth,
  validate(subscriptionSchema),
  asyncHandler(async (req, res) => {
    const data = await createSubscription(req.body)
    res.status(201).json({ data })
  }),
)

router.patch(
  '/subscriptions/:id',
  requireAuth,
  validate(subscriptionUpdateSchema),
  asyncHandler(async (req, res) => {
    const data = await prisma.subscription.update({
      where: { id: req.params.id },
      data: {
        ...(req.body.isActive !== undefined ? { isActive: req.body.isActive } : {}),
        ...(req.body.intervalDays !== undefined
          ? { intervalDays: req.body.intervalDays }
          : {}),
        ...(req.body.nextRunAt !== undefined
          ? { nextRunAt: new Date(req.body.nextRunAt) }
          : {}),
      },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        product: { select: { id: true, name: true, price: true } },
      },
    })

    res.json({ data })
  }),
)

router.post(
  '/subscriptions/:id/run',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = await runSubscription({
      subscriptionId: req.params.id,
      actor: req.auth,
    })

    res.status(201).json({ data })
  }),
)

export default router
