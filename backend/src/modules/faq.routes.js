import { Router } from 'express'
import { z } from 'zod'

import { requireAuth, requireRole } from '../lib/auth.js'
import { ApiError } from '../lib/errors.js'
import { asyncHandler } from '../lib/http.js'
import { prisma } from '../lib/prisma.js'
import { validate } from '../lib/validate.js'

const router = Router()

const faqSchema = z.object({
  question: z.string().min(5).max(200),
  answer: z.string().min(5).max(1000),
  isPublished: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
})

router.get(
  '/faq',
  requireAuth,
  requireRole('OWNER'),
  asyncHandler(async (req, res) => {
    const items = await prisma.faq.findMany({ orderBy: { sortOrder: 'asc' } })
    res.json({ data: { items, total: items.length } })
  }),
)

router.post(
  '/faq',
  requireAuth,
  requireRole('OWNER'),
  validate(faqSchema),
  asyncHandler(async (req, res) => {
    const last = await prisma.faq.findFirst({ orderBy: { sortOrder: 'desc' } })

    const faq = await prisma.faq.create({
      data: {
        question: req.body.question.trim(),
        answer: req.body.answer.trim(),
        isPublished: req.body.isPublished ?? false,
        sortOrder: req.body.sortOrder ?? (last?.sortOrder ?? 0) + 1,
      },
    })

    res.status(201).json({ data: faq })
  }),
)

router.patch(
  '/faq/:id',
  requireAuth,
  requireRole('OWNER'),
  validate(faqSchema.partial()),
  asyncHandler(async (req, res) => {
    const existing = await prisma.faq.findUnique({ where: { id: req.params.id } })

    if (!existing) {
      throw ApiError.notFound('FAQ tidak ditemukan.')
    }

    const faq = await prisma.faq.update({
      where: { id: existing.id },
      data: {
        ...(req.body.question !== undefined
          ? { question: req.body.question.trim() }
          : {}),
        ...(req.body.answer !== undefined ? { answer: req.body.answer.trim() } : {}),
        ...(req.body.isPublished !== undefined
          ? { isPublished: req.body.isPublished }
          : {}),
        ...(req.body.sortOrder !== undefined ? { sortOrder: req.body.sortOrder } : {}),
      },
    })

    res.json({ data: faq })
  }),
)

router.delete(
  '/faq/:id',
  requireAuth,
  requireRole('OWNER'),
  asyncHandler(async (req, res) => {
    const existing = await prisma.faq.findUnique({ where: { id: req.params.id } })

    if (!existing) {
      throw ApiError.notFound('FAQ tidak ditemukan.')
    }

    await prisma.faq.delete({ where: { id: existing.id } })
    res.status(204).end()
  }),
)

export default router