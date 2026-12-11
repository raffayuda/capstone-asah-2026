import { Router } from 'express'
import { z } from 'zod'

import { requireAuth } from '../lib/auth.js'
import { ApiError } from '../lib/errors.js'
import { asyncHandler } from '../lib/http.js'
import { resolveMediaFromSources, sendImageBuffer } from '../lib/media-helper.js'
import { prisma } from '../lib/prisma.js'
import { validate } from '../lib/validate.js'
import {
  createWaterQualityCheck,
  getWaterQualityOverview,
  recordFilterService,
  uploadWaterPhoto,
  waterPhotoAbsolutePath,
} from '../lib/water-quality-service.js'

const router = Router()

const optionalNumber = (min, max) =>
  z.preprocess(
    (val) => (val === '' || val === undefined || val === null ? null : Number(val)),
    z.number().min(min).max(max).nullable(),
  )

const checkSchema = z.object({
  filterId: z.string().trim().min(1).nullable().optional(),
  ph: optionalNumber(0, 14),
  tdsPpm: optionalNumber(0, 100000),
  turbidityNtu: optionalNumber(0, 100),
  notes: z.string().trim().max(500).nullable().optional(),
})

const createFilterSchema = z.object({
  name: z.string().trim().min(2).max(120),
  filterType: z.enum(['SEDIMENT', 'CARBON', 'RO_MEMBRANE', 'UV_LAMP']).default('RO_MEMBRANE'),
  capacityLiters: z.coerce.number().int().min(500).max(500000).default(10000),
  notes: z.string().trim().max(300).nullish(),
})

const serviceFilterSchema = z.object({
  action: z.enum(['BACKWASH', 'REPLACE']).default('BACKWASH'),
  notes: z.string().trim().max(300).nullish(),
})

router.get(
  '/water-quality/overview',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ data: await getWaterQualityOverview() })
  }),
)

router.post(
  '/water-quality/checks',
  requireAuth,
  uploadWaterPhoto,
  validate(checkSchema),
  asyncHandler(async (req, res) => {
    const check = await createWaterQualityCheck({
      ...req.body,
      file: req.file ?? null,
      checkedById: req.auth.user.id,
    })

    res.status(201).json({ data: check })
  }),
)

router.get(
  '/water-quality/checks/:id/photo',
  requireAuth,
  asyncHandler(async (req, res) => {
    const check = await prisma.waterQualityCheck.findUnique({
      where: { id: req.params.id },
      select: { id: true, photoData: true, photoStorageKey: true, photoMimeType: true },
    })
    if (!check || (!check.photoStorageKey && !check.photoData)) {
      throw ApiError.notFound('Foto pemeriksaan air tidak ditemukan.')
    }

    const filePath = check.photoStorageKey ? waterPhotoAbsolutePath(check.photoStorageKey) : null
    const buffer = await resolveMediaFromSources({
      dbBuffer: check.photoData,
      diskPath: filePath,
      onRecover: (buf) =>
        prisma.waterQualityCheck.update({
          where: { id: check.id },
          data: { photoData: buf },
        }),
    })

    if (!buffer) {
      throw ApiError.notFound('Berkas foto pemeriksaan tidak ditemukan pada penyimpanan.')
    }

    sendImageBuffer(res, {
      buffer,
      mimeType: check.photoMimeType || 'image/jpeg',
    })
  }),
)

router.post(
  '/water-quality/filters',
  requireAuth,
  validate(createFilterSchema),
  asyncHandler(async (req, res) => {
    const filter = await prisma.waterFilter.create({ data: req.body })
    res.status(201).json({ data: filter })
  }),
)

router.post(
  '/water-quality/filters/:id/service',
  requireAuth,
  validate(serviceFilterSchema),
  asyncHandler(async (req, res) => {
    const filter = await recordFilterService({
      filterId: req.params.id,
      action: req.body.action,
      notes: req.body.notes ?? null,
    })
    res.json({ data: filter })
  }),
)

export default router
