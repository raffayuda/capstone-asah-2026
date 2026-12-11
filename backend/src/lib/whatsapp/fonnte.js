import axios from 'axios'

import { env } from '../../config/env.js'
import { getBotSettings } from '../bot-settings.js'
import { ApiError } from '../errors.js'

/**
 * Klien Fonnte (https://fonnte.com) — gateway WhatsApp tidak resmi yang bekerja
 * lewat WhatsApp Web.
 *
 * Catatan penting:
 * - Token Fonnte = kunci penuh untuk mengirim pesan atas nama nomor depot.
 *   Hanya dibaca dari environment, tidak pernah disimpan di database.
 * - Fonnte tidak menyediakan signature webhook, sehingga keaslian pemanggil
 *   diverifikasi lewat rahasia pada URL (lihat whatsapp.routes.js).
 */

export function isWhatsappConfigured() {
  return Boolean(env.FONNTE_TOKEN?.trim())
}

/** Bot hanya aktif bila token tersedia DAN pemilik mengaktifkannya. */
export function isWhatsappEnabled() {
  return isWhatsappConfigured() && env.WA_BOT_ENABLED
}

export async function getWhatsappConfig() {
  return (await getBotSettings()).whatsapp
}

export async function isWhatsappEnabledAsync() {
  return (await getWhatsappConfig()).enabled
}

export async function sendWhatsappMessage({
  target,
  message,
  url = null,
  fileBuffer = null,
  fileName = 'qris.png',
  mimeType = 'image/png',
  inboxId = null,
  typing = false,
}) {
  if (!isWhatsappConfigured()) {
    throw new ApiError(
      503,
      'WA_NOT_CONFIGURED',
      'Token Fonnte belum dikonfigurasi. Isi FONNTE_TOKEN di environment backend.',
    )
  }

  if (!target || !String(target).trim()) {
    throw new ApiError(400, 'WA_TARGET_INVALID', 'Nomor tujuan WhatsApp tidak valid.')
  }

  if (!message || !String(message).trim()) {
    throw new ApiError(400, 'WA_MESSAGE_INVALID', 'Isi pesan WhatsApp tidak boleh kosong.')
  }

  try {
    let requestBody
    const headers = {
      Accept: 'application/json',
      Authorization: env.FONNTE_TOKEN.trim(),
    }

    let parsedInboxId = null
    if (env.WA_USE_INBOXID && inboxId !== null && inboxId !== undefined && String(inboxId).trim()) {
      const parsed = Number.parseInt(String(inboxId), 10)
      if (Number.isInteger(parsed) && parsed > 0) {
        parsedInboxId = parsed
      }
    }

    if (fileBuffer && process.env.NODE_ENV !== 'test') {
      const formData = new FormData()
      formData.append('target', String(target).trim())
      formData.append('message', String(message).slice(0, 4000))
      formData.append('typing', String(Boolean(typing)))
      if (parsedInboxId) formData.append('inboxid', String(parsedInboxId))
      formData.append('file', new Blob([fileBuffer], { type: mimeType }), fileName)
      requestBody = formData
    } else {
      const payload = {
        target: String(target).trim(),
        message: String(message).slice(0, 4000),
        typing: Boolean(typing),
      }
      if (url) payload.url = url
      if (parsedInboxId) payload.inboxid = parsedInboxId
      headers['Content-Type'] = 'application/json'
      requestBody = payload
    }

    const response = await axios.post(
      `${env.FONNTE_API_URL.replace(/\/$/, '')}/send`,
      requestBody,
      {
        headers,
        timeout: env.FONNTE_TIMEOUT_MS,
        validateStatus: () => true,
      },
    )

    const data = response.data && typeof response.data === 'object' ? response.data : null

    if (response.status < 200 || response.status >= 300 || data?.status === false) {
      throw new ApiError(
        502,
        'WA_SEND_FAILED',
        `Gagal mengirim pesan WhatsApp${data?.reason ? `: ${data.reason}` : '.'}`,
      )
    }

    return data
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
      throw new ApiError(504, 'WA_TIMEOUT', 'Fonnte tidak merespons tepat waktu.')
    }
    throw new ApiError(502, 'WA_UNREACHABLE', 'Tidak dapat menghubungi layanan Fonnte.')
  }
}
