import { env } from '../../config/env.js'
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

export async function sendWhatsappMessage({ target, message, inboxId = null, typing = false }) {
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

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), env.FONNTE_TIMEOUT_MS)

  try {
    const payload = {
      target: String(target).trim(),
      message: String(message).slice(0, 4000),
      typing: Boolean(typing),
    }

    // Fonnte menolak inboxid bertipe string ("invalid/empty body value");
    // nilainya wajib integer. Fitur ini juga hanya berguna bila "Inbox"
    // diaktifkan pada device, jadi default-nya tidak dikirim.
    if (env.WA_USE_INBOXID && inboxId !== null && inboxId !== undefined && String(inboxId).trim()) {
      const parsedInboxId = Number.parseInt(String(inboxId), 10)
      if (Number.isInteger(parsedInboxId) && parsedInboxId > 0) {
        payload.inboxid = parsedInboxId
      }
    }

    const response = await fetch(`${env.FONNTE_API_URL.replace(/\/$/, '')}/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: env.FONNTE_TOKEN.trim(),
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })

    const data = await response.json().catch(() => null)

    if (!response.ok || data?.status === false) {
      throw new ApiError(
        502,
        'WA_SEND_FAILED',
        `Gagal mengirim pesan WhatsApp${data?.reason ? `: ${data.reason}` : '.'}`,
      )
    }

    return data
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (error?.name === 'AbortError') {
      throw new ApiError(504, 'WA_TIMEOUT', 'Fonnte tidak merespons tepat waktu.')
    }
    throw new ApiError(502, 'WA_UNREACHABLE', 'Tidak dapat menghubungi layanan Fonnte.')
  } finally {
    clearTimeout(timer)
  }
}
