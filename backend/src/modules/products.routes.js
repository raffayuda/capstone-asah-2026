import { Router } from 'express'
import { z } from 'zod'

import { requireAuth, requireRole } from '../lib/auth.js'
import { ApiError } from '../lib/errors.js'
import { asyncHandler } from '../lib/http.js'
import { prisma } from '../lib/prisma.js'
import { validate } from '../lib/validate.js'

const router = Router()

const productBody = z.object({
  name: z.string().min(2).max(120),
  description: z.string().max(500).nullish(),
  price: z.number().int().min(0),
  isActive: z.boolean().optional(),
})

const productPatch = productBody
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Tidak ada perubahan yang dikirim.',
  })

router.get(
  '/products',
  requireAuth,
  asyncHandler(async (req, res) => {
    const isActiveFilter = req.query.isActive

    const items = await prisma.product.findMany({
      where:
        isActiveFilter === undefined
          ? undefined
          : { isActive: isActiveFilter === 'true' },
      orderBy: { createdAt: 'asc' },
    })

    res.json({ data: { items, total: items.length } })
  }),
)

router.post(
  '/products',
  requireAuth,
  requireRole('OWNER'),
  validate(productBody),
  asyncHandler(async (req, res) => {
    const product = await prisma.product.create({
      data: {
        name: req.body.name.trim(),
        description: req.body.description?.trim() || null,
        price: req.body.price,
        isActive: req.body.isActive ?? true,
      },
    })

    res.status(201).json({ data: product })
  }),
)

router.patch(
  '/products/:id',
  requireAuth,
  requireRole('OWNER'),
  validate(productPatch),
  asyncHandler(async (req, res) => {
    const existing = await prisma.product.findUnique({ where: { id: req.params.id } })

    if (!existing) {
      throw ApiError.notFound('Produk tidak ditemukan.')
    }

    const product = await prisma.product.update({
      where: { id: existing.id },
      data: {
        ...(req.body.name !== undefined ? { name: req.body.name.trim() } : {}),
        ...(req.body.description !== undefined
          ? { description: req.body.description?.trim() || null }
          : {}),
        ...(req.body.price !== undefined ? { price: req.body.price } : {}),
        ...(req.body.isActive !== undefined ? { isActive: req.body.isActive } : {}),
      },
    })

    res.json({ data: product })
  }),
)

export default router