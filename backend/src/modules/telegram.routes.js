import crypto from 'node:crypto'

import { Router } from 'express'
import { z } from 'zod'

import { env } from '../config/env.js'
import { requireAuth, requireRole } from '../lib/auth.js'
import { botSettingsPatchSchema, updateChannelBotSettings } from '../lib/bot-settings.js'
import { ApiError } from '../lib/errors.js'
import { asyncHandler } from '../lib/http.js'
import {
  fetchTelegramFileBuffer,
  resolveMediaFromSources,
  sendImageBuffer,
} from '../lib/media-helper.js'
import { prisma } from '../lib/prisma.js'
import { handleTelegramUpdate, telegramMediaPath } from '../lib/telegram/bot.js'
import {
  getTelegramConfig,
  getTelegramMe,
  isTelegramConfigured,
  sendTelegramMessage,
  setTelegramWebhook,
} from '../lib/telegram/client.js'
import { validate } from '../lib/validate.js'

const router = Router()

const messageListSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  chatId: z.string().max(40).optional(),
  direction: z.enum(['IN', 'OUT']).optional(),
})

const sendSchema = z.object({
  chatId: z.string().trim().min(1).max(40),
  message: z.string().trim().min(1).max(2000),
})

const webhookSetupSchema = z.object({
  url: z.string().url(),
})

function timingSafeEqual(a, b) {
  const bufA = Buffer.from(String(a))
  const bufB = Buffer.from(String(b))
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

function isWebhookSecretValid(req) {
  const secret = env.TELEGRAM_WEBHOOK_SECRET?.trim()
  if (!secret) return false
  const headerToken = req.get('x-telegram-bot-api-secret-token') ?? ''
  return timingSafeEqual(headerToken, secret)
}

router.post('/telegram/webhook', async (req, res) => {
  const secret = env.TELEGRAM_WEBHOOK_SECRET?.trim()
  if (!secret) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint tidak tersedia.' } })
    return
  }

  if (!isWebhookSecretValid(req)) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Secret token Telegram tidak valid.' } })
    return
  }

  const update = req.body && typeof req.body === 'object' ? req.body : {}

  try {
    await handleTelegramUpdate(update)
  } catch (error) {
    console.error('[telegram] gagal memproses update:', error?.message)
  }

  res.status(200).json({ ok: true })
})

router.get(
  '/telegram/status',
  requireAuth,
  asyncHandler(async (req, res) => {
    const config = await getTelegramConfig()
    let bot = null
    if (config.configured) {
      bot = await getTelegramMe().catch(() => null)
    }

    res.json({
      data: {
        ...config,
        bot: bot ? { id: bot.id, username: bot.username, firstName: bot.first_name } : null,
      },
    })
  }),
)

router.patch(
  '/telegram/settings',
  requireAuth,
  requireRole('OWNER'),
  validate(botSettingsPatchSchema),
  asyncHandler(async (req, res) => {
    const config = await updateChannelBotSettings('telegram', req.body, req.auth.user.id)
    let bot = null
    if (config.configured) {
      bot = await getTelegramMe().catch(() => null)
    }

    res.json({
      data: {
        ...config,
        bot: bot ? { id: bot.id, username: bot.username, firstName: bot.first_name } : null,
      },
    })
  }),
)

router.get(
  '/telegram/messages',
  requireAuth,
  validate(messageListSchema, 'query'),
  asyncHandler(async (req, res) => {
    const { page, pageSize, chatId, direction } = req.query
    const where = {
      ...(chatId ? { chatId } : {}),
      ...(direction ? { direction } : {}),
    }

    const [total, items] = await Promise.all([
      prisma.telegramMessage.count({ where }),
      prisma.telegramMessage.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          direction: true,
          chatId: true,
          username: true,
          contactName: true,
          body: true,
          messageId: true,
          dedupeKey: true,
          mediaFileId: true,
          mediaStorageKey: true,
          mediaMimeType: true,
          mediaSize: true,
          classificationLabel: true,
          classificationConfidence: true,
          orderId: true,
          createdAt: true,
          order: { select: { id: true, orderNumber: true, status: true } },
        },
      }),
    ])

    res.json({ data: { items, meta: { page, pageSize, total } } })
  }),
)

router.get(
  '/telegram/messages/:id/media',
  requireAuth,
  asyncHandler(async (req, res) => {
    const row = await prisma.telegramMessage.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        mediaData: true,
        mediaFileId: true,
        mediaStorageKey: true,
        mediaMimeType: true,
      },
    })
    if (!row || (!row.mediaStorageKey && !row.mediaData && !row.mediaFileId)) {
      throw ApiError.notFound('Lampiran pesan Telegram tidak ditemukan.')
    }

    const filePath = row.mediaStorageKey ? telegramMediaPath(row.mediaStorageKey) : null
    const buffer = await resolveMediaFromSources({
      dbBuffer: row.mediaData,
      diskPath: filePath,
      fallbackFetchers: [() => fetchTelegramFileBuffer(row.mediaFileId)],
      onRecover: (buf) =>
        prisma.telegramMessage.update({
          where: { id: row.id },
          data: { mediaData: buf },
        }),
    })

    if (!buffer) {
      throw ApiError.notFound('Berkas lampiran tidak ditemukan pada penyimpanan.')
    }

    sendImageBuffer(res, {
      buffer,
      mimeType: row.mediaMimeType || 'image/jpeg',
    })
  }),
)

router.post(
  '/telegram/send',
  requireAuth,
  validate(sendSchema),
  asyncHandler(async (req, res) => {
    await sendTelegramMessage({ chatId: req.body.chatId, text: req.body.message })

    const saved = await prisma.telegramMessage.create({
      data: {
        direction: 'OUT',
        chatId: req.body.chatId,
        body: req.body.message,
      },
    })

    res.status(201).json({ data: saved })
  }),
)

router.post(
  '/telegram/set-webhook',
  requireAuth,
  requireRole('OWNER'),
  validate(webhookSetupSchema),
  asyncHandler(async (req, res) => {
    const secret = env.TELEGRAM_WEBHOOK_SECRET?.trim()
    if (!secret) {
      throw ApiError.unprocessable('Isi TELEGRAM_WEBHOOK_SECRET di environment terlebih dahulu.')
    }

    const result = await setTelegramWebhook({
      url: req.body.url,
      secretToken: secret,
    })

    res.json({ data: { ok: Boolean(result), url: req.body.url } })
  }),
)

export default router
