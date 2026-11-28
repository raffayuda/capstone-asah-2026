import axios from 'axios'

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

  try {
    const response = await axios.post(
      `${baseUrl}/classify`,
      { text },
      {
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        timeout: env.CLASSIFIER_TIMEOUT_MS,
        validateStatus: () => true,
      },
    )

    if (response.status < 200 || response.status >= 300) {
      return {
        available: false,
        reason: `Layanan klasifikasi mengembalikan status ${response.status}.`,
      }
    }

    const data = response.data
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
    const isTimeout = error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT'
    const reason = isTimeout
      ? 'Layanan klasifikasi melewati batas waktu.'
      : 'Tidak dapat menghubungi layanan klasifikasi.'
    return { available: false, reason }
  }
}
