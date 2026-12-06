import { Router } from 'express'
import multer from 'multer'
import { z } from 'zod'

import { requireAuth, requireRole } from '../lib/auth.js'
import { ApiError } from '../lib/errors.js'
import { asyncHandler } from '../lib/http.js'
import { prisma } from '../lib/prisma.js'
import {
  buildQrisDataUrl,
  DEPOT_PROFILE_SELECT,
  matchesQrisImageMagic,
  normalizeQrisMimeType,
  serializeDepotProfile,
} from '../lib/qris.js'
import { validate } from '../lib/validate.js'

const router = Router()

const MAX_QRIS_SIZE_BYTES = 2 * 1024 * 1024

const uploadQrisMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_QRIS_SIZE_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!normalizeQrisMimeType(file.mimetype)) {
      cb(ApiError.unprocessable('Format foto QRIS harus PNG, JPEG, atau WebP.'))
      return
    }
    cb(null, true)
  },
}).single('qris')

const profileSchema = z.object({
  name: z.string().min(2).max(120),
  tagline: z.string().max(160).nullish(),
  description: z.string().max(1000).nullish(),
  address: z.string().max(300).nullish(),
  phone: z.string().max(40).nullish(),
  whatsapp: z.string().max(40).nullish(),
  email: z
    .string()
    .max(120)
    .refine((value) => !value || z.string().email().safeParse(value).success, {
      message: 'Format email tidak valid.',
    })
    .nullish(),
  instagram: z.string().max(80).nullish(),
  openingHours: z.record(z.string().max(120)).nullish(),
  qrisMerchantName: z.string().max(80).nullish(),
  isPublishedOnWebsite: z.boolean().optional(),
})

function normalize(value) {
  if (value === undefined) return undefined
  if (typeof value !== 'string') return value
  return value.trim() || null
}

router.get(
  '/depot-profile',
  requireAuth,
  asyncHandler(async (req, res) => {
    const profile = await prisma.depotProfile.findUnique({
      where: { id: 'depot' },
      select: DEPOT_PROFILE_SELECT,
    })
    res.json({ data: serializeDepotProfile(profile) })
  }),
)

router.patch(
  '/depot-profile',
  requireAuth,
  requireRole('OWNER'),
  validate(profileSchema),
  asyncHandler(async (req, res) => {
    const current = await prisma.depotProfile.findUnique({
      where: { id: 'depot' },
      select: { id: true, name: true },
    })

    if (!current) {
      throw ApiError.notFound('Profil depot belum dibuat. Jalankan seed terlebih dahulu.')
    }

    const profile = await prisma.depotProfile.update({
      where: { id: 'depot' },
      data: {
        name: normalize(req.body.name) ?? current.name,
        tagline: normalize(req.body.tagline),
        description: normalize(req.body.description),
        address: normalize(req.body.address),
        phone: normalize(req.body.phone),
        whatsapp: normalize(req.body.whatsapp),
        email: normalize(req.body.email),
        instagram: normalize(req.body.instagram),
        qrisMerchantName: normalize(req.body.qrisMerchantName),
        ...(req.body.openingHours !== undefined
          ? { openingHours: req.body.openingHours }
          : {}),
        ...(req.body.isPublishedOnWebsite !== undefined
          ? { isPublishedOnWebsite: req.body.isPublishedOnWebsite }
          : {}),
        updatedById: req.auth.user.id,
      },
      select: DEPOT_PROFILE_SELECT,
    })

    res.json({ data: serializeDepotProfile(profile) })
  }),
)

router.post(
  '/depot-profile/qris',
  requireAuth,
  requireRole('OWNER'),
  uploadQrisMiddleware,
  asyncHandler(async (req, res) => {
    if (!req.file?.buffer?.length) {
      throw ApiError.badRequest('File foto QRIS wajib diunggah.')
    }

    const mimeType = normalizeQrisMimeType(req.file.mimetype)
    if (!mimeType || !matchesQrisImageMagic(req.file.buffer, mimeType)) {
      throw ApiError.unprocessable('Berkas tidak valid. Unggah gambar PNG, JPEG, atau WebP asli.')
    }

    const current = await prisma.depotProfile.findUnique({
      where: { id: 'depot' },
      select: { id: true },
    })
    if (!current) {
      throw ApiError.notFound('Profil depot belum dibuat. Jalankan seed terlebih dahulu.')
    }

    let qrisMerchantUpdate = {}
    if (req.body?.qrisMerchantName !== undefined) {
      const cleaned = normalize(String(req.body.qrisMerchantName ?? ''))
      if (cleaned && cleaned.length > 80) {
        throw ApiError.unprocessable('Nama pemilik QRIS (A/N) maksimal 80 karakter.')
      }
      qrisMerchantUpdate = { qrisMerchantName: cleaned }
    }

    const profile = await prisma.depotProfile.update({
      where: { id: 'depot' },
      data: {
        qrisImageDataUrl: buildQrisDataUrl(req.file.buffer, mimeType),
        qrisUpdatedAt: new Date(),
        ...qrisMerchantUpdate,
        updatedById: req.auth.user.id,
      },
      select: DEPOT_PROFILE_SELECT,
    })

    res.json({ data: serializeDepotProfile(profile) })
  }),
)

router.delete(
  '/depot-profile/qris',
  requireAuth,
  requireRole('OWNER'),
  asyncHandler(async (req, res) => {
    const current = await prisma.depotProfile.findUnique({
      where: { id: 'depot' },
      select: { id: true },
    })
    if (!current) {
      throw ApiError.notFound('Profil depot belum dibuat. Jalankan seed terlebih dahulu.')
    }

    const keepMerchantName = req.query?.keepMerchantName === 'true'

    const profile = await prisma.depotProfile.update({
      where: { id: 'depot' },
      data: {
        qrisImageDataUrl: null,
        qrisUpdatedAt: null,
        ...(keepMerchantName ? {} : { qrisMerchantName: null }),
        updatedById: req.auth.user.id,
      },
      select: DEPOT_PROFILE_SELECT,
    })

    res.json({ data: serializeDepotProfile(profile) })
  }),
)

export default router