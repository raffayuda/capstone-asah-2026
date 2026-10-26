import { Router } from 'express'
import { z } from 'zod'

import { requireAuth, requireRole } from '../lib/auth.js'
import { ApiError } from '../lib/errors.js'
import { asyncHandler } from '../lib/http.js'
import { prisma } from '../lib/prisma.js'
import { validate } from '../lib/validate.js'
import {
  addDaysToKey,
  dayRangeToUtc,
  enumerateDateKeys,
  isValidDateKey,
  jakartaDateKey,
} from '../lib/datetime.js'

const router = Router()

const rangeSchema = z
  .object({
    from: z.string().optional(),
    to: z.string().optional(),
    date: z.string().optional(),
  })
  .transform((value) => {
    const to = value.to || value.date || jakartaDateKey()
    const from = value.from || (value.date ? value.date : addDaysToKey(to, -6))
    return { from, to }
  })

function resolveRange(query) {
  const { from, to } = query

  if (!isValidDateKey(from) || !isValidDateKey(to)) {
    throw ApiError.badRequest('Format tanggal harus YYYY-MM-DD.')
  }

  if (from > to) {
    throw ApiError.badRequest('Tanggal awal tidak boleh melewati tanggal akhir.')
  }

  if (enumerateDateKeys(from, to).length > 366) {
    throw ApiError.badRequest('Rentang tanggal maksimal 366 hari.')
  }

  return { from, to }
}

function scopeWhere(user, { from, to }) {
  const range = dayRangeToUtc(from)
  const end = dayRangeToUtc(to).end

  return {
    ...(user.role === 'OWNER' ? {} : { cashierId: user.id }),
    transactionAt: { gte: range.start, lt: end },
  }
}

async function summarize(user, from, to) {
  const where = scopeWhere(user, { from, to })

  const [completed, cancelled, cash, nonCash, unverified] = await Promise.all([
    prisma.transaction.aggregate({
      where: { ...where, status: 'SELESAI' },
      _count: { _all: true },
      _sum: { totalAmount: true },
    }),
    prisma.transaction.count({ where: { ...where, status: 'DIBATALKAN' } }),
    prisma.transaction.aggregate({
      where: { ...where, status: 'SELESAI', paymentMethod: 'TUNAI' },
      _sum: { totalAmount: true },
    }),
    prisma.transaction.aggregate({
      where: { ...where, status: 'SELESAI', paymentMethod: 'NON_TUNAI' },
      _sum: { totalAmount: true },
    }),
    prisma.transaction.aggregate({
      where: {
        ...where,
        status: 'SELESAI',
        paymentMethod: 'NON_TUNAI',
        proof: { verificationStatus: { not: 'VERIFIED' } },
      },
      _sum: { totalAmount: true },
    }),
  ])

  const totalAmount = completed._sum.totalAmount ?? 0

  return {
    from,
    to,
    totalTransactions: completed._count._all + cancelled,
    completedTransactions: completed._count._all,
    cancelledTransactions: cancelled,
    totalAmount,
    cashTotal: cash._sum.totalAmount ?? 0,
    nonCashTotal: nonCash._sum.totalAmount ?? 0,
    unverifiedTotal: unverified._sum.totalAmount ?? 0,
  }
}

router.get(
  '/reports/summary',
  requireAuth,
  validate(rangeSchema, 'query'),
  asyncHandler(async (req, res) => {
    const { from, to } = resolveRange(req.query)
    res.json({ data: await summarize(req.auth.user, from, to) })
  }),
)

router.get(
  '/reports/daily',
  requireAuth,
  validate(rangeSchema, 'query'),
  asyncHandler(async (req, res) => {
    const { from, to } = resolveRange(req.query)
    res.json({
      data: {
        ...(await summarize(req.auth.user, from, to)),
        daily: [],
      },
    })
  }),
)

router.get(
  '/reports/weekly',
  requireAuth,
  validate(rangeSchema, 'query'),
  asyncHandler(async (req, res) => {
    const { to } = resolveRange(req.query)
    const weekFrom = addDaysToKey(to, -6)
    const from = weekFrom < req.query.from ? weekFrom : req.query.from

    res.json({
      data: {
        ...(await summarize(req.auth.user, from, to)),
        daily: [],
      },
    })
  }),
)

import {
  getAiIntentIntelligence,
  getCustomerRepurchaseRadar,
  getDemandForecasting,
} from '../lib/analytics-service.js'

router.get(
  '/reports/range',
  requireAuth,
  requireRole('OWNER'),
  validate(rangeSchema, 'query'),
  asyncHandler(async (req, res) => {
    const { from, to } = resolveRange(req.query)
    const user = req.auth.user

    const summary = await summarize(user, from, to)
    const daily = []

    for (const key of enumerateDateKeys(from, to)) {
      daily.push({ date: key, ...(await summarize(user, key, key)) })
    }

    res.json({ data: { ...summary, daily } })
  }),
)

router.get(
  '/reports/ai-insights',
  requireAuth,
  asyncHandler(async (req, res) => {
    const [intentIntelligence, demandForecasting, repurchaseRadar] = await Promise.all([
      getAiIntentIntelligence(),
      getDemandForecasting(),
      getCustomerRepurchaseRadar(),
    ])

    res.json({
      data: {
        intentIntelligence,
        demandForecasting,
        repurchaseRadar,
      },
    })
  }),
)

export default router