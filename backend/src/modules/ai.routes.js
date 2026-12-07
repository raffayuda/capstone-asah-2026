import { Router } from 'express'
import { z } from 'zod'

import { requireAuth, requireRole } from '../lib/auth.js'
import { isClassifierConfigured } from '../lib/ai/classifier.js'
import { respondToMessage } from '../lib/ai/chat.js'
import { listModels } from '../lib/ai/openrouter.js'
import { getAiSettings, getEnvDefaults, isAiEnabled, saveAiSettings } from '../lib/ai/settings.js'
import { asyncHandler } from '../lib/http.js'
import { validate } from '../lib/validate.js'

const router = Router()

const chatSchema = z.object({
  message: z.string().trim().min(1, 'Pesan tidak boleh kosong.').max(1000, 'Pesan maksimal 1000 karakter.'),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(2000),
      }),
    )
    .max(20)
    .optional(),
})

const settingsSchema = z.object({
  model: z.string().trim().min(1).max(120).nullable().optional(),
  temperature: z.number().min(0).max(2).nullable().optional(),
  maxTokens: z.number().int().min(1).max(8000).nullable().optional(),
  systemPrompt: z.string().trim().min(20).max(4000).nullable().optional(),
})

router.get(
  '/ai/status',
  requireAuth,
  asyncHandler(async (req, res) => {
    const settings = await getAiSettings()

    res.json({
      data: {
        provider: 'openrouter',
        engine: 'langgraph',
        enabled: isAiEnabled(),
        apiKeyConfigured: isAiEnabled(),
        model: settings.model,
        modelSource: settings.source.model,
        classifierConfigured: isClassifierConfigured(),
        chatPath: '/api/ai/chat',
      },
    })
  }),
)

router.get(
  '/ai/settings',
  requireAuth,
  requireRole('OWNER'),
  asyncHandler(async (req, res) => {
    const settings = await getAiSettings()

    res.json({
      data: {
        effective: {
          model: settings.model,
          temperature: settings.temperature,
          maxTokens: settings.maxTokens,
          systemPrompt: settings.systemPrompt,
        },
        source: settings.source,
        envDefaults: getEnvDefaults(),
        apiKeyConfigured: isAiEnabled(),
        updatedAt: settings.updatedAt,
      },
    })
  }),
)

router.patch(
  '/ai/settings',
  requireAuth,
  requireRole('OWNER'),
  validate(settingsSchema),
  asyncHandler(async (req, res) => {
    const { model, temperature, maxTokens, systemPrompt } = req.body

    const settings = await saveAiSettings({
      ...(model !== undefined ? { model } : {}),
      ...(temperature !== undefined ? { temperature } : {}),
      ...(maxTokens !== undefined ? { maxTokens } : {}),
      ...(systemPrompt !== undefined ? { systemPrompt } : {}),
      updatedById: req.auth.user.id,
    })

    res.json({
      data: {
        effective: {
          model: settings.model,
          temperature: settings.temperature,
          maxTokens: settings.maxTokens,
          systemPrompt: settings.systemPrompt,
        },
        source: settings.source,
        envDefaults: getEnvDefaults(),
        apiKeyConfigured: isAiEnabled(),
        updatedAt: settings.updatedAt,
      },
    })
  }),
)

router.get(
  '/ai/models',
  requireAuth,
  requireRole('OWNER'),
  asyncHandler(async (req, res) => {
    const search = String(req.query.search ?? '').trim().toLowerCase()
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit ?? '60', 10) || 60, 1), 200)

    const models = await listModels()
    const filtered = search
      ? models.filter(
          (model) =>
            model.id?.toLowerCase().includes(search) || model.name?.toLowerCase().includes(search),
        )
      : models

    res.json({
      data: {
        total: filtered.length,
        items: filtered.slice(0, limit),
      },
    })
  }),
)

router.post(
  '/ai/chat',
  requireAuth,
  validate(chatSchema),
  asyncHandler(async (req, res) => {
    const result = await respondToMessage({
      text: req.body.message,
      history: req.body.history,
      context: {
        channel: 'DASHBOARD',
        isStaff: true,
        allowOrderCreation: false,
      },
    })

    res.json({ data: result })
  }),
)

export default router
