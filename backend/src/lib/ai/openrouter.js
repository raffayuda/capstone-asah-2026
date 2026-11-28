import axios from 'axios'

import { env } from '../../config/env.js'
import { ApiError } from '../errors.js'
import { isAiEnabled } from './settings.js'

/**
 * Klien OpenRouter.
 *
 * Model TIDAK di-hardcode: `model` dikirim dari pemanggil, sehingga owner dapat
 * berganti model (atau menempelkan ID model apa pun dari OpenRouter) lewat
 * pengaturan di dashboard tanpa mengubah kode.
 */

function authHeaders() {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
  }

  if (env.OPENROUTER_APP_URL?.trim()) headers['HTTP-Referer'] = env.OPENROUTER_APP_URL.trim()
  if (env.OPENROUTER_APP_NAME?.trim()) headers['X-Title'] = env.OPENROUTER_APP_NAME.trim()

  return headers
}

function mapUpstreamError(status, body) {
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
    if (error?.response) throw mapUpstreamError(error.response.status, error.response.data)
    if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
      throw new ApiError(504, 'AI_TIMEOUT', 'Daftar model OpenRouter tidak merespons tepat waktu.')
    }
    throw new ApiError(502, 'AI_UNREACHABLE', 'Tidak dapat menghubungi OpenRouter.')
  }
}

export async function chatCompletion({ model, messages, temperature, maxTokens }) {
  if (!isAiEnabled()) {
    throw new ApiError(
      503,
      'AI_NOT_CONFIGURED',
      'Model generatif belum dikonfigurasi. Isi OPENROUTER_API_KEY di environment backend.',
    )
  }

  const primaryModel = model || env.OPENROUTER_MODEL || 'openrouter/free'
  const fallbackModel = 'openrouter/free'

  async function executeCall(targetModel) {
    try {
      const response = await axios.post(
        `${env.OPENROUTER_BASE_URL.replace(/\/$/, '')}/chat/completions`,
        {
          model: targetModel,
          messages,
          temperature: temperature ?? 0.3,
          max_tokens: Math.max(Number(maxTokens) || 1000, 1000),
          include_reasoning: false,
        },
        {
          headers: authHeaders(),
          timeout: env.OPENROUTER_TIMEOUT_MS,
        },
      )

      const payload = response.data
      const choice = payload?.choices?.[0]

      let rawText = choice?.message?.content || choice?.message?.reasoning
      if (!rawText || typeof rawText !== 'string') {
        throw new ApiError(
          502,
          'AI_EMPTY_RESPONSE',
          'Model generatif tidak mengembalikan jawaban. Coba lagi atau ganti model.',
        )
      }

      let content = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
      if (/^Here'?s a thinking process:/i.test(content)) {
        const parts = content.split(/(?:final answer|draft response|jawaban akhir|response:)/i)
        if (parts.length > 1) {
          content = parts[parts.length - 1].replace(/^[:\s"'\-]+/i, '').replace(/["'\s\-]+$/i, '').trim()
        }
      }
      content = content || rawText.trim()

      return {
        content,
        model: payload?.model ?? targetModel,
        finishReason: choice?.finish_reason ?? null,
        usage: payload?.usage
          ? {
              promptTokens: payload.usage.prompt_tokens ?? null,
              completionTokens: payload.usage.completion_tokens ?? null,
              totalTokens: payload.usage.total_tokens ?? null,
            }
          : null,
      }
    } catch (error) {
      if (error instanceof ApiError) throw error
      if (error?.response) throw mapUpstreamError(error.response.status, error.response.data)
      console.error('[openrouter axios error]:', error?.message, error?.cause)
      if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
        throw new ApiError(
          504,
          'AI_TIMEOUT',
          'Model generatif tidak merespons tepat waktu. Coba lagi atau ganti model yang lebih cepat.',
        )
      }
      throw new ApiError(502, 'AI_UNREACHABLE', `Tidak dapat menghubungi OpenRouter: ${error?.message || ''}`)
    }
  }

  try {
    return await executeCall(primaryModel)
  } catch (error) {
    // Jika model utama gagal (empty response, timeout, credit, not found, atau provider down),
    // coba otomatis dengan model fallback aman agar bot WA tetap menjawab lancar.
    if (primaryModel !== fallbackModel) {
      console.warn(`[ai] model ${primaryModel} gagal (${error.message}), mencoba fallback ke ${fallbackModel}...`)
      try {
        return await executeCall(fallbackModel)
      } catch (fallbackError) {
        console.error(`[ai] model fallback ${fallbackModel} juga gagal:`, fallbackError.message)
      }
    }
    throw error
  }
}
