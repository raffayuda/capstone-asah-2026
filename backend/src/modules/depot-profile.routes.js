import { Router } from 'express'
import { z } from 'zod'

import { requireAuth, requireRole } from '../lib/auth.js'
import { ApiError } from '../lib/errors.js'
import { asyncHandler } from '../lib/http.js'
import { prisma } from '../lib/prisma.js'
import { validate } from '../lib/validate.js'

const router = Router()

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
    const profile = await prisma.depotProfile.findUnique({ where: { id: 'depot' } })
    res.json({ data: profile })
  }),
)

router.patch(
  '/depot-profile',
  requireAuth,
  requireRole('OWNER'),
  validate(profileSchema),
  asyncHandler(async (req, res) => {
    const current = await prisma.depotProfile.findUnique({ where: { id: 'depot' } })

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
        ...(req.body.openingHours !== undefined
          ? { openingHours: req.body.openingHours }
          : {}),
        ...(req.body.isPublishedOnWebsite !== undefined
          ? { isPublishedOnWebsite: req.body.isPublishedOnWebsite }
          : {}),
        updatedById: req.auth.user.id,
      },
    })

    res.json({ data: profile })
  }),
)

export default router