import { ChatOpenAI } from '@langchain/openai'
import axios from 'axios'

import { env } from '../../config/env.js'
import { ApiError } from '../errors.js'
import { getOpenRouterAppUrl } from '../origin.js'
import { isAiEnabled } from './settings.js'

/**
 * Klien & factory model OpenRouter.
 *
 * Model TIDAK di-hardcode: `model` dikirim dari pemanggil, sehingga owner dapat
 * berganti model (atau menempelkan ID model apa pun dari OpenRouter) lewat
 * pengaturan di dashboard tanpa mengubah kode.
 */

export function buildOpenRouterHeaders() {
  const headers = {}
  const appUrl = getOpenRouterAppUrl()
  if (appUrl) headers['HTTP-Referer'] = appUrl
  if (env.OPENROUTER_APP_NAME?.trim()) headers['X-Title'] = env.OPENROUTER_APP_NAME.trim()
  return headers
}

export function createOpenRouterChatModel({ model, temperature, maxTokens }) {
  return new ChatOpenAI({
    model: model || env.OPENROUTER_MODEL || 'openrouter/free',
    apiKey: env.OPENROUTER_API_KEY,
    temperature: temperature ?? 0.3,
    maxTokens: Math.max(Number(maxTokens) || 1000, 1000),
    maxRetries: 0,
    timeout: env.OPENROUTER_TIMEOUT_MS,
    configuration: {
      baseURL: env.OPENROUTER_BASE_URL.replace(/\/$/, ''),
      defaultHeaders: buildOpenRouterHeaders(),
    },
    modelKwargs: {
      include_reasoning: false,
    },
  })
}

export function getUpstreamHttpStatus(error) {
  return error?.status ?? error?.response?.status ?? null
}

function mapUpstreamStatus(status, body) {
  let detail = ''
  if (body && typeof body === 'object') {
    detail = body?.error?.message || body?.message || ''
  } else {
    try {
      const parsed = JSON.parse(body)
      detail = parsed?.error?.message || parsed?.message || ''
    } catch {
      detail = String(body || '').slice(0, 200)
    }
  }

  if (status === 401 || status === 403) {
    return new ApiError(
      502,
      'AI_AUTH_ERROR',
      'Kunci OpenRouter tidak valid atau tidak memiliki izin. Periksa OPENROUTER_API_KEY.',
    )
  }

  if (status === 402) {
    return new ApiError(
      402,
      'AI_INSUFFICIENT_CREDIT',
      'Kredit OpenRouter tidak mencukupi untuk model yang dipilih.',
    )
  }

  if (status === 429) {
    return new ApiError(
      429,
      'AI_RATE_LIMITED',
      'Permintaan ke model generatif sedang dibatasi (rate limit). Coba lagi sebentar lagi.',
    )
  }

  if (status === 404) {
    return new ApiError(
      502,
      'AI_MODEL_NOT_FOUND',
      'Model tidak ditemukan di OpenRouter. Periksa kembali ID model di pengaturan.',
    )
  }

  return new ApiError(
    502,
    'AI_UPSTREAM_ERROR',
    `Model generatif mengembalikan kesalahan${detail ? `: ${detail}` : '.'}`,
  )
}

export function mapOpenRouterError(error) {
  if (error instanceof ApiError) return error

  const status = getUpstreamHttpStatus(error)
  if (status) {
    const body = error?.response?.data ?? error?.error ?? { message: error?.message }
    return mapUpstreamStatus(status, body)
  }

  const msg = String(error?.message || '')
  if (
    error?.code === 'ECONNABORTED' ||
    error?.code === 'ETIMEDOUT' ||
    error?.name === 'APIConnectionTimeoutError' ||
    /timed out|timeout/i.test(msg)
  ) {
    return new ApiError(
      504,
      'AI_TIMEOUT',
      'Model generatif tidak merespons tepat waktu. Coba lagi atau ganti model yang lebih cepat.',
    )
  }

  console.error('[openrouter client error]:', msg, error?.cause || '')
  return new ApiError(502, 'AI_UNREACHABLE', `Tidak dapat menghubungi OpenRouter: ${msg}`)
}

export async function listModels() {
  try {
    const headers = { Accept: 'application/json' }
    if (isAiEnabled()) headers.Authorization = `Bearer ${env.OPENROUTER_API_KEY}`

    const response = await axios.get(`${env.OPENROUTER_BASE_URL.replace(/\/$/, '')}/models`, {
      headers,
      timeout: env.OPENROUTER_TIMEOUT_MS,
    })

    const payload = response.data
    const data = Array.isArray(payload?.data) ? payload.data : []

    return data.map((model) => {
      const prompt = Number.parseFloat(model?.pricing?.prompt)
      const completion = Number.parseFloat(model?.pricing?.completion)

      return {
        id: model?.id,
        name: model?.name ?? model?.id,
        contextLength: model?.context_length ?? null,
        modality: model?.architecture?.modality ?? null,
        promptUsdPerMillion: Number.isFinite(prompt) ? Number((prompt * 1_000_000).toFixed(4)) : null,
        completionUsdPerMillion: Number.isFinite(completion)
          ? Number((completion * 1_000_000).toFixed(4))
          : null,
      }
    })
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (error?.response) throw mapUpstreamStatus(error.response.status, error.response.data)
    if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
      throw new ApiError(504, 'AI_TIMEOUT', 'Daftar model OpenRouter tidak merespons tepat waktu.')
    }
    throw new ApiError(502, 'AI_UNREACHABLE', 'Tidak dapat menghubungi OpenRouter.')
  }
}

export function cleanResponseText(rawText) {
  let content = String(rawText ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
  if (/^Here'?s a thinking process:/i.test(content)) {
    const parts = content.split(/(?:final answer|draft response|jawaban akhir|response:)/i)
    if (parts.length > 1) {
      content = parts[parts.length - 1]
        .replace(/^[:\s"'-]+/i, '')
        .replace(/["'\s-]+$/i, '')
        .trim()
    }
  }
  return content || String(rawText ?? '').trim()
}

export async function chatCompletion(options) {
  const { runLangGraphReasoningLoop } = await import('./langgraph-agent.js')
  return runLangGraphReasoningLoop(options)
}

const EMBEDDING_FALLBACK_MODELS = ['baai/bge-m3', 'openai/text-embedding-3-small']

/**
 * Menghasilkan embedding vektor lewat OpenRouter `/embeddings` untuk sistem RAG.
 * Mengembalikan `{ vectors, model }` atau `null` bila layanan tidak aktif/gagal,
 * agar alur utama dapat fallback dengan mulus tanpa menghentikan chatbot.
 */
export async function createEmbedding(input, { model } = {}) {
  if (!isAiEnabled()) return null
  const inputs = (Array.isArray(input) ? input : [input])
    .map((item) => String(item ?? '').trim())
    .filter(Boolean)
  if (inputs.length === 0) return null

  const primary = model?.trim() || env.OPENROUTER_EMBEDDING_MODEL
  const candidates =
    env.NODE_ENV === 'test'
      ? [primary]
      : [...new Set([primary, ...EMBEDDING_FALLBACK_MODELS])]

  const baseUrl = env.OPENROUTER_BASE_URL.replace(/\/$/, '')
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
    ...buildOpenRouterHeaders(),
  }

  for (const targetModel of candidates) {
    try {
      const response = await axios.post(
        `${baseUrl}/embeddings`,
        {
          model: targetModel,
          input: inputs.length === 1 ? inputs[0] : inputs,
        },
        {
          headers,
          timeout: Math.min(env.OPENROUTER_TIMEOUT_MS, 12000),
        },
      )

      const items = response.data?.data
      if (!Array.isArray(items) || items.length !== inputs.length) continue
      const ordered = [...items].sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
      const vectors = ordered.map((item) => item?.embedding)
      if (!vectors.every((vec) => Array.isArray(vec) && vec.length > 0)) continue

      return {
        vectors,
        model: response.data?.model || targetModel,
      }
    } catch (error) {
      console.warn(
        `[openrouter embedding] model ${targetModel} gagal:`,
        error?.response?.status || error?.message,
      )
    }
  }

  return null
}
