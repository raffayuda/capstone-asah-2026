import crypto from 'node:crypto'

import { env } from '../../config/env.js'
import { ApiError } from '../errors.js'

/**
 * Klien SumoPod (sandbox/production) untuk pembayaran QRIS.
 *
 * Hanya memakai API key dari environment, tidak pernah dari klien. Semua nominal
 * dikirim dari server berdasarkan total pesanan.
 */

export function isSumopodConfigured() {
  return Boolean(env.SUMOPOD_API_KEY?.trim())
}

function baseUrl() {
  return env.SUMOPOD_BASE_URL.replace(/\/$/, '')
}

export async function createQrisPayment({
  orderNumber,
  amount,
  successUrl,
  cancelUrl,
}) {
  if (!isSumopodConfigured()) {
    throw new ApiError(
      503,
      'PAYMENT_NOT_CONFIGURED',
      'Pembayaran QRIS belum dikonfigurasi. Isi SUMOPOD_API_KEY di environment backend.',
    )
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), env.SUMOPOD_TIMEOUT_MS)

  try {
    const requestBody = {
      order_id: orderNumber,
      amount,
      currency: 'IDR',
      expires_in_hours: env.SUMOPOD_EXPIRES_HOURS,
      payment_method_type_code: env.SUMOPOD_PAYMENT_METHOD,
    }

    // SumoPod validator mewajibkan return URL berprotokol HTTPS ('redirecturl').
    // Pada lingkungan lokal (http://localhost), jangan sertakan return URL agar tidak ditolak 400.
    if (successUrl && /^https:\/\//i.test(successUrl)) {
      requestBody.success_return_url = successUrl
    }
    if (cancelUrl && /^https:\/\//i.test(cancelUrl)) {
      requestBody.cancel_return_url = cancelUrl
    }

    const response = await fetch(`${baseUrl()}/api/v1/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Api-Key': env.SUMOPOD_API_KEY.trim(),
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    })

    const payload = await response.json().catch(() => null)
    const data = payload?.data || payload

    const paymentId = data?.payment_id || data?.id
    const paymentLinkUrl = data?.payment_link_url || data?.payment_url

    if (!response.ok || !paymentId || !paymentLinkUrl) {
      const errorMsg =
        (typeof payload?.error === 'string' && payload?.details
          ? `${payload.error}: ${payload.details}`
          : null) ||
        (typeof payload?.error === 'string' ? payload.error : null) ||
        payload?.message ||
        payload?.error?.message ||
        data?.message ||
        `Gagal membuat pembayaran QRIS (HTTP ${response.status}).`

      throw new ApiError(502, 'PAYMENT_CREATE_FAILED', errorMsg)
    }

    return {
      ...data,
      payment_id: paymentId,
      payment_link_url: paymentLinkUrl,
    }
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (error?.name === 'AbortError') {
      throw new ApiError(504, 'PAYMENT_TIMEOUT', 'Payment gateway tidak merespons tepat waktu.')
    }
    throw new ApiError(502, 'PAYMENT_UNREACHABLE', 'Tidak dapat menghubungi payment gateway.')
  } finally {
    clearTimeout(timer)
  }
}

function safeEqual(received, expected) {
  const a = Buffer.from(String(received ?? ''))
  const b = Buffer.from(String(expected ?? ''))
  if (a.length === 0 || a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

/**
 * Verifikasi webhook. Mendukung dua cara dari SumoPod:
 * - X-Webhook-Token (sederhana, disarankan untuk mulai)
 * - signature Svix (svix-id, svix-timestamp, svix-signature) atas raw body
 *
 * Bila keduanya belum dikonfigurasi, webhook dianggap tidak valid.
 */
export function verifySumopodWebhook({ headers, rawBody }) {
  const token = env.SUMOPOD_WEBHOOK_TOKEN?.trim()
  const secret = env.SUMOPOD_WEBHOOK_SECRET?.trim()

  if (!token && !secret) return false

  // 1. Verifikasi X-Webhook-Token bila token dikonfigurasi dan header tersedia
  if (token && headers?.['x-webhook-token']) {
    if (safeEqual(headers['x-webhook-token'], token)) {
      return true
    }
  }

  // 2. Verifikasi Svix signature bila secret dikonfigurasi dan header signature tersedia
  if (secret && headers && rawBody) {
    const svixId = headers['svix-id']
    const svixTimestamp = headers['svix-timestamp']
    const svixSignature = headers['svix-signature']

    if (svixId && svixTimestamp && svixSignature) {
      try {
        const secretBytes = Buffer.from(secret.replace(/^whsec_/, ''), 'base64')
        const signedContent = `${svixId}.${svixTimestamp}.${rawBody.toString('utf8')}`
        const expected = crypto
          .createHmac('sha256', secretBytes)
          .update(signedContent)
          .digest('base64')

        const candidates = String(svixSignature)
          .split(' ')
          .map((part) => part.split(',')[1])
          .filter(Boolean)

        if (candidates.includes(expected)) {
          return true
        }
      } catch {
        // Abaikan error format kunci/signature Svix tidak valid
      }
    }
  }

  return false
}

