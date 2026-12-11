import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import axios from 'axios'
import multer from 'multer'

import { env } from '../config/env.js'
import { getDemandForecasting } from './analytics-service.js'
import { describeWaterPhoto } from './ai/vision.js'
import { ApiError } from './errors.js'
import { readUploadedFileBuffer } from './media-helper.js'
import { prisma } from './prisma.js'
import { effectiveUploadLimit, resolveStorageDir } from './storage-path.js'

const waterMediaRoot = resolveStorageDir(env.WATER_MEDIA_DIR)
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp'])

const waterPhotoStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, waterMediaRoot)
  },
  filename: (req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase().slice(0, 10) || '.jpg'
    cb(null, `${crypto.randomUUID()}${extension}`)
  },
})

export const uploadWaterPhoto = multer({
  storage: waterPhotoStorage,
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      cb(ApiError.unprocessable('Format foto harus JPEG, PNG, atau WebP.'))
      return
    }
    cb(null, true)
  },
  limits: { fileSize: effectiveUploadLimit(env.MAX_PROOF_SIZE_BYTES), files: 1 },
}).single('photo')

export function waterPhotoAbsolutePath(storageKey) {
  const resolved = path.resolve(waterMediaRoot, storageKey)
  if (!resolved.startsWith(waterMediaRoot)) {
    throw ApiError.badRequest('Lokasi berkas tidak valid.')
  }
  return resolved
}

export function litersFromProductName(name, quantity = 1) {
  const match = String(name ?? '').match(/(\d+)\s*(?:liter|l)\b/i)
  const perUnit = match ? Number.parseInt(match[1], 10) : 19
  return Math.max(1, perUnit) * Math.max(1, Number(quantity) || 1)
}

export async function ensureDefaultFilter() {
  const count = await prisma.waterFilter.count()
  if (count > 0) return

  await prisma.waterFilter.create({
    data: {
      name: 'Filter RO & Karbon Utama',
      filterType: 'RO_MEMBRANE',
      capacityLiters: 10000,
      notes: 'Unit penyaringan utama depot',
    },
  })
}

async function computeLitersSince(sinceDate) {
  const items = await prisma.transactionItem.findMany({
    where: {
      productId: { not: null },
      transaction: {
        status: 'SELESAI',
        transactionAt: { gte: sinceDate },
      },
    },
    select: {
      productNameSnapshot: true,
      quantity: true,
    },
  })

  return items.reduce(
    (sum, item) => sum + litersFromProductName(item.productNameSnapshot, item.quantity),
    0,
  )
}

function evaluatePermenkesFallback({ ph, tdsPpm, turbidityNtu, filterUsageRatio }) {
  const reasons = []
  let severity = 0

  if (ph !== null && ph !== undefined) {
    if (ph < 6.0 || ph > 9.0) {
      severity = Math.max(severity, 2)
      reasons.push(`pH ${ph.toFixed(2)} di luar batas aman ekstrem (6,5–8,5).`)
    } else if (ph < 6.5 || ph > 8.5) {
      severity = Math.max(severity, 1)
      reasons.push(`pH ${ph.toFixed(2)} sedikit keluar dari rentang ideal Permenkes (6,5–8,5).`)
    } else {
      reasons.push(`pH ${ph.toFixed(2)} berada dalam rentang ideal (6,5–8,5).`)
    }
  }

  if (tdsPpm !== null && tdsPpm !== undefined) {
    if (tdsPpm > 500) {
      severity = Math.max(severity, 2)
      reasons.push(`TDS ${Math.round(tdsPpm)} ppm melebihi ambang baku mutu air minum (500 ppm).`)
    } else if (tdsPpm > 200) {
      severity = Math.max(severity, 1)
      reasons.push(`TDS ${Math.round(tdsPpm)} ppm meningkat; periksa efektivitas membran RO/filter.`)
    } else {
      reasons.push(`TDS ${Math.round(tdsPpm)} ppm tergolong baik (< 200 ppm).`)
    }
  }

  if (turbidityNtu !== null && turbidityNtu !== undefined) {
    if (turbidityNtu > 5) {
      severity = Math.max(severity, 2)
      reasons.push(`Kekeruhan ${turbidityNtu.toFixed(2)} NTU tinggi (> 5 NTU).`)
    } else if (turbidityNtu > 3) {
      severity = Math.max(severity, 1)
      reasons.push(`Kekeruhan ${turbidityNtu.toFixed(2)} NTU mendekati batas (3 NTU).`)
    }
  }

  if (filterUsageRatio !== null && filterUsageRatio !== undefined) {
    const pct = Math.round(filterUsageRatio * 100)
    if (filterUsageRatio >= 1) {
      severity = Math.max(severity, 2)
      reasons.push(`Kapasitas filter sudah mencapai ${pct}% (wajib ganti/servis).`)
    } else if (filterUsageRatio >= 0.85) {
      severity = Math.max(severity, 1)
      reasons.push(`Pemakaian filter sudah ${pct}% mendekati batas kapasitas.`)
    }
  }

  if (reasons.length === 0) {
    reasons.push('Pemeriksaan dicatat berdasarkan observasi petugas.')
  }

  if (severity === 2) {
    return {
      riskStatus: 'PERLU_TINDAKAN',
      reasons,
      recommendedAction:
        'Hentikan pengisian sementara, lakukan backwash/penggantian katrid filter, lalu uji ulang pH & TDS sebelum dijual.',
    }
  }

  if (severity === 1) {
    return {
      riskStatus: 'WASPADA',
      reasons,
      recommendedAction:
        'Jadwalkan backwash dan inspeksi filter dalam 1–2 hari ke depan serta pantau ulang pH & TDS.',
    }
  }

  return {
    riskStatus: 'AMAN',
    reasons,
    recommendedAction:
      'Kualitas air & kondisi filter terpantau normal. Lanjutkan pemeriksaan rutin sesuai jadwal.',
  }
}

async function describeWaterPhotoWithVision({ base64DataUrl, ph, tdsPpm }) {
  return describeWaterPhoto({ base64DataUrl, ph, tdsPpm })
}

export async function getWaterQualityOverview() {
  await ensureDefaultFilter()

  const [filters, checks, demand] = await Promise.all([
    prisma.waterFilter.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.waterQualityCheck.findMany({
      orderBy: { checkedAt: 'desc' },
      take: 30,
      select: {
        id: true,
        filterId: true,
        ph: true,
        tdsPpm: true,
        turbidityNtu: true,
        photoStorageKey: true,
        photoMimeType: true,
        visualLabel: true,
        visualConfidence: true,
        visualNotes: true,
        tabularProbability: true,
        riskStatus: true,
        reasons: true,
        recommendedAction: true,
        filterLitersUsed: true,
        notes: true,
        checkedById: true,
        checkedAt: true,
        filter: { select: { id: true, name: true, filterType: true } },
        checkedBy: { select: { id: true, name: true } },
      },
    }),
    getDemandForecasting().catch(() => ({ estimatedWaterLiters: 0 })),
  ])

  const dailyEstimatedLiters = Math.max(0, Number(demand?.estimatedWaterLiters) || 0)

  const enrichedFilters = await Promise.all(
    filters.map(async (filter) => {
      const litersUsed = await computeLitersSince(filter.lastReplacedAt)
      const capacity = Math.max(1, filter.capacityLiters)
      const usagePercent = Math.min(999, Math.round((litersUsed / capacity) * 100))
      const remainingLiters = Math.max(0, capacity - litersUsed)
      const estimatedDaysRemaining =
        dailyEstimatedLiters > 0 ? Math.max(0, Math.round(remainingLiters / dailyEstimatedLiters)) : null

      return {
        ...filter,
        litersUsed,
        remainingLiters,
        usagePercent,
        estimatedDaysRemaining,
      }
    }),
  )

  return {
    filters: enrichedFilters,
    latestCheck: checks[0] ?? null,
    checks,
    dailyEstimatedLiters,
    mlConfigured: Boolean(env.ML_SERVICE_URL?.trim() || env.AI_SERVICE_URL?.trim()),
  }
}

export async function createWaterQualityCheck({
  filterId = null,
  ph = null,
  tdsPpm = null,
  turbidityNtu = null,
  notes = null,
  file = null,
  checkedById = null,
}) {
  if (ph === null && tdsPpm === null && turbidityNtu === null && !file) {
    throw ApiError.unprocessable('Isi minimal satu parameter (pH, TDS, kekeruhan) atau unggah foto air/filter.')
  }

  await ensureDefaultFilter()

  const filter = filterId
    ? await prisma.waterFilter.findUnique({ where: { id: filterId } })
    : await prisma.waterFilter.findFirst({ where: { isActive: true }, orderBy: { createdAt: 'asc' } })

  if (filterId && !filter) {
    throw ApiError.notFound('Unit filter tidak ditemukan.')
  }

  const filterLitersUsed = filter ? await computeLitersSince(filter.lastReplacedAt) : null
  const filterUsageRatio =
    filter && filter.capacityLiters > 0 ? filterLitersUsed / filter.capacityLiters : null

  let imageBuffer = null
  let imageBase64 = null
  let base64DataUrl = null
  if (file) {
    imageBuffer = await readUploadedFileBuffer(file)
    if (imageBuffer && imageBuffer.length > 0) {
      imageBase64 = imageBuffer.toString('base64')
      base64DataUrl = `data:${file.mimetype};base64,${imageBase64}`
    }
  }

  let mlResult = null
  const mlUrl = (env.ML_SERVICE_URL?.trim() || env.AI_SERVICE_URL?.trim() || '').replace(/\/$/, '')
  if (mlUrl) {
    try {
      const response = await axios.post(
        `${mlUrl}/predict-water-quality`,
        {
          ph,
          tds_ppm: tdsPpm,
          turbidity_ntu: turbidityNtu,
          filter_usage_ratio: filterUsageRatio,
          image_base64: imageBase64,
        },
        {
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          timeout: env.ML_TIMEOUT_MS,
        },
      )
      mlResult = response.data
    } catch (error) {
      console.warn('[water-quality] ML service gagal, memakai fallback aturan:', error?.message)
    }
  }

  const fallback = evaluatePermenkesFallback({
    ph,
    tdsPpm,
    turbidityNtu,
    filterUsageRatio,
  })

  const riskStatus = mlResult?.risk_status || fallback.riskStatus
  let reasons = Array.isArray(mlResult?.reasons) && mlResult.reasons.length
    ? [...mlResult.reasons]
    : [...fallback.reasons]
  const recommendedAction = mlResult?.recommended_action || fallback.recommendedAction

  const imagePred = mlResult?.image_prediction ?? null
  const tabularPred = mlResult?.tabular_prediction ?? null

  const visionResult = await describeWaterPhotoWithVision({ base64DataUrl, ph, tdsPpm })
  const isNonWaterSample = Boolean(file && visionResult && visionResult.isWaterSample === false)

  let visualLabel = null
  let visualConfidence = null

  if (isNonWaterSample) {
    visualLabel = 'BUKAN_SAMPEL'
    visualConfidence = null
    reasons = reasons.filter(
      (item) => !/^(?:Analisis visual foto|Foto menunjukkan indikasi)/i.test(String(item)),
    )
    reasons.push('Foto yang diunggah bukan sampel air atau katrid filter (prediksi visual diabaikan).')
  } else if (imagePred) {
    visualLabel = imagePred.visual_label ?? null
    if (imagePred.visual_label === 'DIRTY') {
      visualConfidence = imagePred.dirty_probability
    } else if (imagePred.visual_label === 'CLEAN') {
      visualConfidence = imagePred.clean_probability ?? null
    } else {
      visualConfidence = Math.max(
        Number(imagePred.clean_probability) || 0,
        Number(imagePred.dirty_probability) || 0,
      )
    }
  }

  return prisma.waterQualityCheck.create({
    data: {
      filterId: filter?.id ?? null,
      ph,
      tdsPpm,
      turbidityNtu,
      photoStorageKey: file?.path ? path.basename(file.path) : null,
      photoMimeType: file?.mimetype ?? null,
      photoData: imageBuffer,
      visualLabel,
      visualConfidence,
      visualNotes: visionResult?.description ?? null,
      tabularProbability: tabularPred?.potable_probability ?? null,
      riskStatus,
      reasons,
      recommendedAction,
      filterLitersUsed,
      notes: notes ? String(notes).trim().slice(0, 500) : null,
      checkedById,
    },
    select: {
      id: true,
      filterId: true,
      ph: true,
      tdsPpm: true,
      turbidityNtu: true,
      photoStorageKey: true,
      photoMimeType: true,
      visualLabel: true,
      visualConfidence: true,
      visualNotes: true,
      tabularProbability: true,
      riskStatus: true,
      reasons: true,
      recommendedAction: true,
      filterLitersUsed: true,
      notes: true,
      checkedById: true,
      checkedAt: true,
      filter: { select: { id: true, name: true, filterType: true } },
      checkedBy: { select: { id: true, name: true } },
    },
  })
}

export async function recordFilterService({ filterId, action = 'BACKWASH', notes }) {
  const filter = await prisma.waterFilter.findUnique({ where: { id: filterId } })
  if (!filter) throw ApiError.notFound('Unit filter tidak ditemukan.')

  const now = new Date()
  const data =
    action === 'REPLACE'
      ? {
          lastReplacedAt: now,
          lastBackwashAt: now,
          ...(notes ? { notes } : {}),
        }
      : {
          lastBackwashAt: now,
          ...(notes ? { notes } : {}),
        }

  return prisma.waterFilter.update({
    where: { id: filterId },
    data,
  })
}
