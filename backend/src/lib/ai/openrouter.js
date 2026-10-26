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

function mapUpstreamError(status, bodyText) {
  let detail = ''
  try {
    const parsed = JSON.parse(bodyText)
    detail = parsed?.error?.message || parsed?.message || ''
  } catch {
    detail = String(bodyText || '').slice(0, 200)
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
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), env.OPENROUTER_TIMEOUT_MS)

  try {
    const headers = { Accept: 'application/json' }
    if (isAiEnabled()) headers.Authorization = `Bearer ${env.OPENROUTER_API_KEY}`

    const response = await fetch(`${env.OPENROUTER_BASE_URL.replace(/\/$/, '')}/models`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    })

    if (!response.ok) throw mapUpstreamError(response.status, await response.text())

    const payload = await response.json()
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
    if (error?.name === 'AbortError') {
      throw new ApiError(504, 'AI_TIMEOUT', 'Daftar model OpenRouter tidak merespons tepat waktu.')
    }
    throw new ApiError(502, 'AI_UNREACHABLE', 'Tidak dapat menghubungi OpenRouter.')
  } finally {
    clearTimeout(timer)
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
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), env.OPENROUTER_TIMEOUT_MS)

    try {
      const response = await fetch(`${env.OPENROUTER_BASE_URL.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          model: targetModel,
          messages,
          temperature: temperature ?? 0.3,
          max_tokens: Math.max(Number(maxTokens) || 1000, 1000),
          include_reasoning: false,
        }),
        signal: controller.signal,
      })

      if (!response.ok) {
        throw mapUpstreamError(response.status, await response.text())
      }

      const payload = await response.json()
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
      console.error('[openrouter fetch error]:', error?.message, error?.cause)
      if (error?.name === 'AbortError') {
        throw new ApiError(
          504,
          'AI_TIMEOUT',
          'Model generatif tidak merespons tepat waktu. Coba lagi atau ganti model yang lebih cepat.',
        )
      }
      throw new ApiError(502, 'AI_UNREACHABLE', `Tidak dapat menghubungi OpenRouter: ${error?.message || ''}`)
    } finally {
      clearTimeout(timer)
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
