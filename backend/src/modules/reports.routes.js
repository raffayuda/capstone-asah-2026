import { Router } from 'express'
import ExcelJS from 'exceljs'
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

async function buildRangeReport(user, from, to) {
  const scope = user.role === 'OWNER' ? {} : { cashierId: user.id }
  const range = dayRangeToUtc(from)
  const end = dayRangeToUtc(to).end

  const [transactions, bounds] = await Promise.all([
    prisma.transaction.findMany({
      where: {
        ...scope,
        transactionAt: { gte: range.start, lt: end },
      },
      select: {
        transactionAt: true,
        status: true,
        paymentMethod: true,
        totalAmount: true,
        proof: { select: { verificationStatus: true } },
      },
      orderBy: { transactionAt: 'asc' },
    }),
    prisma.transaction.aggregate({
      where: scope,
      _min: { transactionAt: true },
      _max: { transactionAt: true },
      _count: { _all: true },
    }),
  ])

  const dailyMap = new Map()
  for (const key of enumerateDateKeys(from, to)) {
    dailyMap.set(key, {
      date: key,
      totalTransactions: 0,
      completedTransactions: 0,
      cancelledTransactions: 0,
      totalAmount: 0,
      cashTotal: 0,
      nonCashTotal: 0,
      unverifiedTotal: 0,
    })
  }

  let completedTransactions = 0
  let cancelledTransactions = 0
  let totalAmount = 0
  let cashTotal = 0
  let nonCashTotal = 0
  let unverifiedTotal = 0

  for (const tx of transactions) {
    const row = dailyMap.get(jakartaDateKey(tx.transactionAt))
    if (!row) continue

    row.totalTransactions += 1

    if (tx.status === 'DIBATALKAN') {
      row.cancelledTransactions += 1
      cancelledTransactions += 1
      continue
    }

    row.completedTransactions += 1
    row.totalAmount += tx.totalAmount
    completedTransactions += 1
    totalAmount += tx.totalAmount

    if (tx.paymentMethod === 'TUNAI') {
      row.cashTotal += tx.totalAmount
      cashTotal += tx.totalAmount
    } else {
      row.nonCashTotal += tx.totalAmount
      nonCashTotal += tx.totalAmount
      if (tx.proof && tx.proof.verificationStatus !== 'VERIFIED') {
        row.unverifiedTotal += tx.totalAmount
        unverifiedTotal += tx.totalAmount
      }
    }
  }

  const availableRange =
    bounds._count._all > 0 && bounds._min.transactionAt && bounds._max.transactionAt
      ? {
          earliestDate: jakartaDateKey(bounds._min.transactionAt),
          latestDate: jakartaDateKey(bounds._max.transactionAt),
          totalTransactions: bounds._count._all,
        }
      : null

  return {
    from,
    to,
    totalTransactions: completedTransactions + cancelledTransactions,
    completedTransactions,
    cancelledTransactions,
    totalAmount,
    cashTotal,
    nonCashTotal,
    unverifiedTotal,
    availableRange,
    daily: [...dailyMap.values()],
  }
}

router.get(
  '/reports/range',
  requireAuth,
  requireRole('OWNER'),
  validate(rangeSchema, 'query'),
  asyncHandler(async (req, res) => {
    const { from, to } = resolveRange(req.query)
    res.json({ data: await buildRangeReport(req.auth.user, from, to) })
  }),
)

router.get(
  '/reports/export',
  requireAuth,
  requireRole('OWNER'),
  validate(rangeSchema, 'query'),
  asyncHandler(async (req, res) => {
    const { from, to } = resolveRange(req.query)
    const user = req.auth.user

    const summary = await summarize(user, from, to)

    const transactions = await prisma.transaction.findMany({
      where: scopeWhere(user, { from, to }),
      include: {
        cashier: { select: { name: true } },
        proof: { select: { verificationStatus: true } },
        items: { select: { productNameSnapshot: true, quantity: true } },
      },
      orderBy: { transactionAt: 'asc' },
    })

    // Rekap harian diturunkan dari satu query yang sama agar tidak menjalankan
    // ratusan query agregat (penting untuk batas waktu serverless).
    const dailyMap = new Map()
    for (const key of enumerateDateKeys(from, to)) {
      dailyMap.set(key, {
        date: key,
        completed: 0,
        cancelled: 0,
        cash: 0,
        nonCash: 0,
        unverified: 0,
        total: 0,
      })
    }

    for (const tx of transactions) {
      const row = dailyMap.get(jakartaDateKey(tx.transactionAt))
      if (!row) continue

      if (tx.status === 'DIBATALKAN') {
        row.cancelled += 1
        continue
      }

      row.completed += 1
      row.total += tx.totalAmount

      if (tx.paymentMethod === 'TUNAI') {
        row.cash += tx.totalAmount
      } else {
        row.nonCash += tx.totalAmount
        if (tx.proof && tx.proof.verificationStatus !== 'VERIFIED') {
          row.unverified += tx.totalAmount
        }
      }
    }

    const daily = [...dailyMap.values()]
    const rupiahFormat = '"Rp"#,##0'
    const dateTimeFormat = new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Jakarta',
    })

    const workbook = new ExcelJS.Workbook()
    workbook.creator = 'Depot Air Minum Tirta Mandiri'
    workbook.created = new Date()

    function styleHeaderRow(row) {
      row.font = { bold: true, color: { argb: 'FFFFFFFF' } }
      row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2942' } }
      row.alignment = { vertical: 'middle' }
    }

    // --- Sheet 1: Ringkasan ---
    const summarySheet = workbook.addWorksheet('Ringkasan')
    summarySheet.columns = [
      { header: 'Keterangan', key: 'label', width: 34 },
      { header: 'Nilai', key: 'value', width: 24 },
    ]
    styleHeaderRow(summarySheet.getRow(1))

    const summaryRows = [
      ['Periode', `${from} s/d ${to} (Asia/Jakarta)`],
      ['Transaksi selesai', summary.completedTransactions],
      ['Transaksi dibatalkan', summary.cancelledTransactions],
      ['Total pemasukan', summary.totalAmount],
      ['Pemasukan tunai', summary.cashTotal],
      ['Pemasukan non-tunai', summary.nonCashTotal],
      ['Nilai non-tunai belum diverifikasi', summary.unverifiedTotal],
    ]

    for (const [label, value] of summaryRows) {
      const row = summarySheet.addRow({ label, value })
      if (typeof value === 'number') row.getCell('value').numFmt = rupiahFormat
    }

    summarySheet.addRow([])
    summarySheet.addRow({
      label: 'Catatan',
      value: 'Transaksi dibatalkan tidak dihitung sebagai pemasukan.',
    })

    // --- Sheet 2: Rekap Harian ---
    const dailySheet = workbook.addWorksheet('Rekap Harian')
    dailySheet.columns = [
      { header: 'Tanggal', key: 'date', width: 14 },
      { header: 'Selesai', key: 'completed', width: 10 },
      { header: 'Dibatalkan', key: 'cancelled', width: 12 },
      { header: 'Tunai', key: 'cash', width: 16 },
      { header: 'Non-Tunai', key: 'nonCash', width: 16 },
      { header: 'Belum Diverifikasi', key: 'unverified', width: 20 },
      { header: 'Total', key: 'total', width: 16 },
    ]
    styleHeaderRow(dailySheet.getRow(1))
    dailySheet.views = [{ state: 'frozen', ySplit: 1 }]

    for (const row of daily) {
      const added = dailySheet.addRow(row)
      for (const column of ['cash', 'nonCash', 'unverified', 'total']) {
        added.getCell(column).numFmt = rupiahFormat
      }
    }

    // --- Sheet 3: Transaksi ---
    const txSheet = workbook.addWorksheet('Transaksi')
    txSheet.columns = [
      { header: 'Nomor Transaksi', key: 'number', width: 26 },
      { header: 'Waktu (WIB)', key: 'time', width: 24 },
      { header: 'Kasir', key: 'cashier', width: 22 },
      { header: 'Metode', key: 'method', width: 12 },
      { header: 'Status', key: 'status', width: 13 },
      { header: 'Item', key: 'items', width: 46 },
      { header: 'Total', key: 'total', width: 16 },
    ]
    styleHeaderRow(txSheet.getRow(1))
    txSheet.views = [{ state: 'frozen', ySplit: 1 }]

    for (const tx of transactions) {
      const added = txSheet.addRow({
        number: tx.transactionNumber,
        time: dateTimeFormat.format(tx.transactionAt),
        cashier: tx.cashier?.name ?? '-',
        method: tx.paymentMethod === 'TUNAI' ? 'Tunai' : 'Non-Tunai',
        status: tx.status === 'SELESAI' ? 'Selesai' : 'Dibatalkan',
        items: tx.items
          .map((item) => `${item.productNameSnapshot} x${item.quantity}`)
          .join(', '),
        total: tx.totalAmount,
      })
      added.getCell('total').numFmt = rupiahFormat
    }

    const buffer = await workbook.xlsx.writeBuffer()

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    res.setHeader('Content-Disposition', `attachment; filename="laporan-depot-${from}_${to}.xlsx"`)
    res.setHeader('Content-Length', buffer.byteLength)
    res.end(Buffer.from(buffer))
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