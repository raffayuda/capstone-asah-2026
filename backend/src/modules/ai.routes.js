import axios from 'axios'
import { Router } from 'express'
import multer from 'multer'
import { z } from 'zod'

import { env } from '../config/env.js'
import { requireAuth, requireRole } from '../lib/auth.js'
import { isClassifierConfigured } from '../lib/ai/classifier.js'
import { respondToMessage } from '../lib/ai/chat.js'
import { listAiInteractions } from '../lib/ai/history.js'
import { listModels } from '../lib/ai/openrouter.js'
import { getRagStatus, syncRagIndex } from '../lib/ai/rag.js'
import {
  MAX_RAG_DOC_BYTES,
  createRagDocument,
  deleteRagDocument,
  listRagDocuments,
} from '../lib/ai/rag-documents.js'
import { getAiSettings, getEnvDefaults, isAiEnabled, saveAiSettings } from '../lib/ai/settings.js'
import { asyncHandler } from '../lib/http.js'
import { validate } from '../lib/validate.js'

const router = Router()

const uploadRagDoc = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_RAG_DOC_BYTES, files: 1 },
}).single('file')

const chatSchema = z.object({
  message: z.string().trim().min(1, 'Pesan tidak boleh kosong.').max(1000, 'Pesan maksimal 1000 karakter.'),
  sessionId: z.string().trim().max(100).optional(),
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
        ragEnabled: env.RAG_ENABLED,
        embeddingModel: env.OPENROUTER_EMBEDDING_MODEL,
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
        channel: 'WEB_DASHBOARD',
        userId: req.auth.user.id,
        sessionId: req.body.sessionId || `staff:${req.auth.user.id}`,
        isStaff: true,
        allowOrderCreation: false,
      },
    })

    res.json({ data: result })
  }),
)

router.get(
  '/ai/history',
  requireAuth,
  asyncHandler(async (req, res) => {
    const channel = req.query.channel ? String(req.query.channel).trim() : null
    const sessionId = req.query.sessionId ? String(req.query.sessionId).trim() : null
    const limit = req.query.limit ? Number.parseInt(String(req.query.limit), 10) : 40
    const items = await listAiInteractions({ channel, sessionId, limit })
    res.json({ data: { items } })
  }),
)

router.get(
  '/ai/rag/status',
  requireAuth,
  asyncHandler(async (req, res) => {
    const statusData = await getRagStatus()
    res.json({ data: statusData })
  }),
)

router.post(
  '/ai/rag/reindex',
  requireAuth,
  requireRole('OWNER'),
  asyncHandler(async (req, res) => {
    const result = await syncRagIndex({ force: true })
    res.json({ data: result })
  }),
)

router.get(
  '/ai/rag/documents',
  requireAuth,
  asyncHandler(async (req, res) => {
    const items = await listRagDocuments()
    res.json({ data: { items } })
  }),
)

router.post(
  '/ai/rag/documents',
  requireAuth,
  requireRole('OWNER'),
  uploadRagDoc,
  asyncHandler(async (req, res) => {
    const result = await createRagDocument({
      title: req.body?.title,
      rawText: req.body?.content,
      file: req.file ?? null,
      uploadedById: req.auth.user.id,
    })
    res.status(201).json({ data: result })
  }),
)

router.delete(
  '/ai/rag/documents/:id',
  requireAuth,
  requireRole('OWNER'),
  asyncHandler(async (req, res) => {
    const result = await deleteRagDocument(req.params.id)
    res.json({ data: result })
  }),
)

router.get(
  '/ml/overview',
  requireAuth,
  asyncHandler(async (req, res) => {
    const baseUrl = (env.ML_SERVICE_URL || env.AI_SERVICE_URL || '').trim().replace(/\/$/, '')
    if (!baseUrl) {
      res.json({
        data: {
          configured: false,
          online: false,
          intent: null,
          depot: null,
        },
      })
      return
    }

    const timeout = Math.min(env.ML_TIMEOUT_MS, 5000)
    const [intentRes, depotRes] = await Promise.allSettled([
      axios.get(`${baseUrl}/model-info`, { timeout }),
      axios.get(`${baseUrl}/depot-model-info`, { timeout }),
    ])

    const intent = intentRes.status === 'fulfilled' ? intentRes.value.data : null
    const depot = depotRes.status === 'fulfilled' ? depotRes.value.data : null

    res.json({
      data: {
        configured: true,
        online: Boolean(intent || depot),
        serviceUrl: baseUrl,
        intent,
        depot,
      },
    })
  }),
)

export default router
