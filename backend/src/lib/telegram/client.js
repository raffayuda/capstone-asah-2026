import axios from 'axios'

import { env } from '../../config/env.js'
import { getBotSettings } from '../bot-settings.js'
import { ApiError } from '../errors.js'

export function isTelegramConfigured() {
  return Boolean(env.TELEGRAM_BOT_TOKEN?.trim())
}

export function isTelegramEnabled() {
  return isTelegramConfigured() && env.TELEGRAM_BOT_ENABLED
}

export async function getTelegramConfig() {
  return (await getBotSettings()).telegram
}

export async function isTelegramEnabledAsync() {
  return (await getTelegramConfig()).enabled
}

function apiBase() {
  const token = env.TELEGRAM_BOT_TOKEN?.trim()
  if (!token) {
    throw new ApiError(
      503,
      'TELEGRAM_NOT_CONFIGURED',
      'Token bot Telegram belum diisi (TELEGRAM_BOT_TOKEN).',
    )
  }
  return `${env.TELEGRAM_API_URL.replace(/\/$/, '')}/bot${token}`
}

async function callTelegram(method, payload = {}, { isFormData = false } = {}) {
  try {
    const response = await axios.post(`${apiBase()}/${method}`, payload, {
      headers: isFormData
        ? { Accept: 'application/json' }
        : { 'Content-Type': 'application/json', Accept: 'application/json' },
      timeout: env.TELEGRAM_TIMEOUT_MS,
      validateStatus: () => true,
    })

    const data = response.data
    if (response.status < 200 || response.status >= 300 || !data?.ok) {
      throw new ApiError(
        502,
        'TELEGRAM_API_ERROR',
        data?.description || `Gagal memanggil Telegram API (${method}).`,
      )
    }

    return data.result
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
      throw new ApiError(504, 'TELEGRAM_TIMEOUT', 'Telegram API tidak merespons tepat waktu.')
    }
    throw new ApiError(502, 'TELEGRAM_UNREACHABLE', 'Tidak dapat menghubungi Telegram API.')
  }
}

export async function getTelegramMe() {
  return callTelegram('getMe', {})
}

export async function setTelegramWebhook({ url, secretToken }) {
  return callTelegram('setWebhook', {
    url,
    ...(secretToken ? { secret_token: secretToken } : {}),
    allowed_updates: ['message'],
  })
}

export async function sendTelegramMessage({ chatId, text, replyMarkup }) {
  if (!chatId) throw ApiError.badRequest('chatId Telegram wajib diisi.')
  if (!text || !String(text).trim()) {
    throw ApiError.badRequest('Isi pesan Telegram tidak boleh kosong.')
  }

  return callTelegram('sendMessage', {
    chat_id: String(chatId),
    text: String(text).slice(0, 4096),
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  })
}

export async function sendTelegramPhoto({
  chatId,
  photoBuffer,
  fileName = 'qris.png',
  mimeType = 'image/png',
  caption,
  replyMarkup,
}) {
  if (!chatId) throw ApiError.badRequest('chatId Telegram wajib diisi.')
  if (!photoBuffer) throw ApiError.badRequest('Berkas foto wajib diisi.')

  const formData = new FormData()
  formData.append('chat_id', String(chatId))
  formData.append('photo', new Blob([photoBuffer], { type: mimeType }), fileName)
  if (caption) {
    formData.append('caption', String(caption).slice(0, 1024))
  }
  if (replyMarkup) {
    formData.append('reply_markup', JSON.stringify(replyMarkup))
  }

  return callTelegram('sendPhoto', formData, { isFormData: true })
}

export async function getTelegramFile(fileId) {
  return callTelegram('getFile', { file_id: fileId })
}

export async function downloadTelegramFileBuffer(filePath) {
  const token = env.TELEGRAM_BOT_TOKEN?.trim()
  const base = env.TELEGRAM_API_URL.replace(/\/$/, '')
  const url = `${base}/file/bot${token}/${String(filePath).replace(/^\/+/, '')}`

  const response = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: env.TELEGRAM_TIMEOUT_MS,
    maxContentLength: env.TELEGRAM_MEDIA_MAX_BYTES,
  })

  return {
    buffer: Buffer.from(response.data),
    mimeType: String(response.headers?.['content-type'] ?? 'image/jpeg'),
  }
}
