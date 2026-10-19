import { env } from '../../config/env.js'

/**
 * Klien untuk layanan klasifikasi pesan (FastAPI, `services/message-classifier`).
 *
 * Fungsi ini TIDAK pernah melempar error: kegagalan layanan klasifikasi tidak
 * boleh menghentikan chatbot atau alur utama. Pemanggil menerima objek dengan
 * `available: false` dan dapat memakai fallback.
 */

const CLASSIFIER_LABELS = [
  'harga_produk',
  'pemesanan',
  'jam_operasional',
  'keluhan',
  'informasi_umum',
  'lainnya',
]

export function isClassifierConfigured() {
  return Boolean(env.AI_SERVICE_URL?.trim())
}

export function isKnownLabel(label) {
  return CLASSIFIER_LABELS.includes(label)
}

export async function classifyMessage(text) {
  if (!isClassifierConfigured()) {
    return { available: false, reason: 'AI_SERVICE_URL belum dikonfigurasi.' }
  }

  const baseUrl = env.AI_SERVICE_URL.replace(/\/$/, '')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), env.CLASSIFIER_TIMEOUT_MS)

  try {
    const response = await fetch(`${baseUrl}/classify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ text }),
      signal: controller.signal,
    })

    if (!response.ok) {
      return {
        available: false,
        reason: `Layanan klasifikasi mengembalikan status ${response.status}.`,
      }
    }

    const data = await response.json()
    const label = isKnownLabel(data?.label) ? data.label : 'lainnya'

    return {
      available: true,
      label,
      confidence: typeof data?.confidence === 'number' ? data.confidence : null,
      needsClarification: Boolean(data?.needs_clarification),
      nextAction: data?.next_action ?? null,
      modelVersion: data?.model_version ?? null,
    }
  } catch (error) {
    const reason =
      error?.name === 'AbortError'
        ? 'Layanan klasifikasi melewati batas waktu.'
        : 'Tidak dapat menghubungi layanan klasifikasi.'
    return { available: false, reason }
  } finally {
    clearTimeout(timer)
  }
}
