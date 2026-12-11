import fs from 'node:fs'
import fsPromises from 'node:fs/promises'
import path from 'node:path'

import axios from 'axios'

import { env } from '../config/env.js'
import { prisma } from './prisma.js'
import { resolveStorageDir } from './storage-path.js'
import {
  downloadTelegramFileBuffer,
  getTelegramFile,
  isTelegramConfigured,
} from './telegram/client.js'

function resolveSafeDiskPath(baseEnvDir, storageKey) {
  if (!storageKey) return null
  const root = resolveStorageDir(baseEnvDir)
  const resolved = path.resolve(root, storageKey)
  if (!resolved.startsWith(root)) return null
  return resolved
}

/** Membaca isi berkas hasil unggahan multer ke Buffer (mendukung memoryStorage maupun diskStorage). */
export async function readUploadedFileBuffer(file) {
  if (!file) return null
  if (file.buffer && Buffer.isBuffer(file.buffer)) {
    return file.buffer
  }
  if (file.path) {
    return fsPromises.readFile(file.path).catch(() => null)
  }
  return null
}

/** Mengunduh ulang berkas media Telegram memakai file_id yang tersimpan di database. */
export async function fetchTelegramFileBuffer(fileId) {
  if (!fileId || !isTelegramConfigured()) return null
  try {
    const fileInfo = await getTelegramFile(fileId)
    if (!fileInfo?.file_path) return null
    const downloaded = await downloadTelegramFileBuffer(fileInfo.file_path)
    const buf = downloaded?.buffer
    if (!buf || buf.length === 0 || buf.length > env.TELEGRAM_MEDIA_MAX_BYTES) return null
    return Buffer.from(buf)
  } catch {
    return null
  }
}

/** Mengunduh ulang media gambar dari URL sementara (misal lampiran Fonnte/WhatsApp). */
export async function fetchRemoteMediaBuffer(url, maxBytes = env.WA_MEDIA_MAX_BYTES) {
  if (!url || !/^https?:\/\//i.test(String(url))) return null
  try {
    const response = await axios.get(String(url), {
      responseType: 'arraybuffer',
      timeout: env.FONNTE_TIMEOUT_MS,
      maxContentLength: maxBytes,
      validateStatus: () => true,
    })
    if (response.status < 200 || response.status >= 300) return null
    const mimeType = String(response.headers?.['content-type'] ?? '')
    if (mimeType && !mimeType.startsWith('image/') && !mimeType.includes('octet-stream')) {
      return null
    }
    const buf = Buffer.from(response.data)
    if (buf.length === 0 || buf.length > maxBytes) return null
    return buf
  } catch {
    return null
  }
}

/**
 * Mengambil Buffer media secara berurutan: database -> disk lokal -> fallback eksternal,
 * serta melakukan backfill ke database saat berhasil dipulihkan agar akses berikutnya instan.
 */
export async function resolveMediaFromSources({
  dbBuffer,
  diskPath,
  fallbackFetchers = [],
  onRecover,
}) {
  if (dbBuffer && dbBuffer.length > 0) {
    return Buffer.from(dbBuffer)
  }

  if (diskPath && fs.existsSync(diskPath)) {
    const buf = await fsPromises.readFile(diskPath).catch(() => null)
    if (buf && buf.length > 0) {
      if (onRecover) await Promise.resolve(onRecover(buf)).catch(() => {})
      return buf
    }
  }

  for (const fetcher of fallbackFetchers) {
    const buf = await fetcher().catch(() => null)
    if (buf && buf.length > 0) {
      if (onRecover) await Promise.resolve(onRecover(buf)).catch(() => {})
      return buf
    }
  }

  return null
}

/**
 * Mengambil Buffer bukti pembayaran pesanan dengan pemulihan otomatis dari
 * pesan Telegram/WhatsApp terkait jika berkas `/tmp` serverless sudah hilang.
 */
export async function resolveOrderProofBuffer({ orderId, proof, proofDiskPath }) {
  if (!proof) return null

  return resolveMediaFromSources({
    dbBuffer: proof.imageData,
    diskPath: proofDiskPath,
    fallbackFetchers: [
      async () => {
        const tg = await prisma.telegramMessage.findFirst({
          where: {
            orderId,
            OR: [
              { mediaData: { not: null } },
              { mediaFileId: { not: null } },
              { mediaStorageKey: { not: null } },
            ],
          },
          orderBy: { createdAt: 'desc' },
          select: { id: true, mediaData: true, mediaFileId: true, mediaStorageKey: true },
        })
        if (!tg) return null
        if (tg.mediaData && tg.mediaData.length > 0) return Buffer.from(tg.mediaData)

        const tgDisk = resolveSafeDiskPath(env.TELEGRAM_MEDIA_DIR, tg.mediaStorageKey)
        if (tgDisk && fs.existsSync(tgDisk)) {
          const diskBuf = await fsPromises.readFile(tgDisk).catch(() => null)
          if (diskBuf && diskBuf.length > 0) return diskBuf
        }

        if (tg.mediaFileId) {
          const fetched = await fetchTelegramFileBuffer(tg.mediaFileId)
          if (fetched) {
            await prisma.telegramMessage
              .update({ where: { id: tg.id }, data: { mediaData: fetched } })
              .catch(() => {})
            return fetched
          }
        }
        return null
      },
      async () => {
        const wa = await prisma.whatsappMessage.findFirst({
          where: {
            orderId,
            OR: [
              { mediaData: { not: null } },
              { mediaStorageKey: { not: null } },
              { mediaUrl: { not: null } },
            ],
          },
          orderBy: { createdAt: 'desc' },
          select: { id: true, mediaData: true, mediaStorageKey: true, mediaUrl: true },
        })
        if (!wa) return null
        if (wa.mediaData && wa.mediaData.length > 0) return Buffer.from(wa.mediaData)

        const waDisk = resolveSafeDiskPath(env.WA_MEDIA_DIR, wa.mediaStorageKey)
        if (waDisk && fs.existsSync(waDisk)) {
          const diskBuf = await fsPromises.readFile(waDisk).catch(() => null)
          if (diskBuf && diskBuf.length > 0) return diskBuf
        }

        if (wa.mediaUrl) {
          const fetched = await fetchRemoteMediaBuffer(wa.mediaUrl)
          if (fetched) {
            await prisma.whatsappMessage
              .update({ where: { id: wa.id }, data: { mediaData: fetched } })
              .catch(() => {})
            return fetched
          }
        }
        return null
      },
    ],
    onRecover: (buf) =>
      prisma.orderPaymentProof.update({
        where: { orderId },
        data: { imageData: buf },
      }),
  })
}

/** Mengirim Buffer gambar ke respons Express dengan header Content-Type dan Content-Disposition aman. */
export function sendImageBuffer(res, { buffer, mimeType, fileName }) {
  const safeName = fileName ? String(fileName).replace(/["\r\n]/g, '') : ''
  res.setHeader('Content-Type', mimeType || 'application/octet-stream')
  res.setHeader(
    'Content-Disposition',
    safeName ? `inline; filename="${safeName}"` : 'inline',
  )
  res.setHeader('Cache-Control', 'private, max-age=300')
  res.send(buffer)
}
