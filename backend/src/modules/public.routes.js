import { Router } from 'express'
import { z } from 'zod'

import { env } from '../config/env.js'
import { respondToMessage } from '../lib/ai/chat.js'
import { isClassifierConfigured } from '../lib/ai/classifier.js'
import { isAiEnabled } from '../lib/ai/settings.js'
import { asyncHandler } from '../lib/http.js'
import { prisma } from '../lib/prisma.js'
import { rateLimit } from '../lib/rate-limit.js'
import { validate } from '../lib/validate.js'

const router = Router()

const publicChatSchema = z.object({
  message: z.string().trim().min(1, 'Pesan tidak boleh kosong.').max(500, 'Pesan maksimal 500 karakter.'),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(1000),
      }),
    )
    .max(10)
    .optional(),
})

router.get(
  '/products',
  asyncHandler(async (req, res) => {
    const items = await prisma.product.findMany({
      where: { isActive: true },
      select: { id: true, name: true, description: true, price: true, updatedAt: true },
      orderBy: { createdAt: 'asc' },
    })

    res.json({ data: items })
  }),
)

router.get(
  '/depot-profile',
  asyncHandler(async (req, res) => {
    const profile = await prisma.depotProfile.findUnique({ where: { id: 'depot' } })

    if (!profile || !profile.isPublishedOnWebsite) {
      res.json({ data: null })
      return
    }

    res.json({ data: profile })
  }),
)

router.get(
  '/faqs',
  asyncHandler(async (req, res) => {
    const items = await prisma.faq.findMany({
      where: { isPublished: true },
      select: { id: true, question: true, answer: true },
      orderBy: { sortOrder: 'asc' },
    })

    res.json({ data: items })
  }),
)

// --- Chatbot publik (pelanggan) -------------------------------------------
// Tidak memerlukan login, dibatasi rate per IP. Tidak ada data transaksi atau
// bukti pembayaran yang pernah dikirim ke model generatif.
router.get(
  '/ai/status',
  asyncHandler(async (req, res) => {
    res.json({
      data: {
        enabled: isAiEnabled(),
        classifierConfigured: isClassifierConfigured(),
      },
    })
  }),
)

router.post(
  '/ai/chat',
  rateLimit({
    limit: env.PUBLIC_CHAT_RATE_LIMIT,
    windowMs: env.PUBLIC_CHAT_RATE_WINDOW_MS,
  }),
  validate(publicChatSchema),
  asyncHandler(async (req, res) => {
    const result = await respondToMessage({
      text: req.body.message,
      history: req.body.history,
    })

    res.json({ data: result })
  }),
)

export default router