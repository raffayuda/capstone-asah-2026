import fs from 'node:fs'
import path from 'node:path'

import { env } from '../config/env.js'
import { getPrimaryWebOrigin } from './origin.js'
import { prisma } from './prisma.js'

export const DEFAULT_QRIS_MERCHANT_NAME = 'RAFFA NAGOK'

export const DEPOT_PROFILE_SELECT = {
  id: true,
  name: true,
  tagline: true,
  description: true,
  address: true,
  phone: true,
  whatsapp: true,
  email: true,
  instagram: true,
  openingHours: true,
  qrisMerchantName: true,
  qrisUpdatedAt: true,
  isPublishedOnWebsite: true,
  updatedAt: true,
  updatedById: true,
}

const DATA_URL_REGEX = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i

export function normalizeQrisMimeType(mimeType) {
  const normalized = String(mimeType ?? '').toLowerCase().trim()
  if (normalized === 'image/jpg') return 'image/jpeg'
  if (normalized === 'image/png' || normalized === 'image/jpeg' || normalized === 'image/webp') {
    return normalized
  }
  return null
}

export function normalizeQrisMerchantName(value) {
  const trimmed = typeof value === 'string' ? value.trim() : ''
  return trimmed || DEFAULT_QRIS_MERCHANT_NAME
}

export function serializeDepotProfile(profile) {
  if (!profile) return null
  const { qrisImageDataUrl, ...rest } = profile
  const version = profile.qrisUpdatedAt ? new Date(profile.qrisUpdatedAt).getTime() : null
  return {
    ...rest,
    qrisMerchantName: normalizeQrisMerchantName(profile.qrisMerchantName),
    hasCustomQris: Boolean(qrisImageDataUrl || profile.qrisUpdatedAt),
    qrisVersion: Number.isFinite(version) ? version : null,
  }
}

export function mimeToQrisFileName(mimeType) {
  const normalized = normalizeQrisMimeType(mimeType)
  if (normalized === 'image/jpeg') return 'qris.jpg'
  if (normalized === 'image/webp') return 'qris.webp'
  return 'qris.png'
}

export function matchesQrisImageMagic(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false
  const normalized = normalizeQrisMimeType(mimeType)
  if (normalized === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47
  }
  if (normalized === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  }
  if (normalized === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    )
  }
  return false
}

export function buildQrisDataUrl(buffer, mimeType) {
  const normalized = normalizeQrisMimeType(mimeType) || 'image/png'
  return `data:${normalized};base64,${buffer.toString('base64')}`
}

export function parseQrisDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.trim()) return null
  const match = dataUrl.trim().match(DATA_URL_REGEX)
  if (!match) return null
  const mimeType = normalizeQrisMimeType(match[1])
  if (!mimeType) return null
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64')
  if (!buffer.length) return null
  return { buffer, mimeType }
}

export function getPublicQrisImageUrl({ origin = '', version = null } = {}) {
  const base = (origin || getPrimaryWebOrigin()).trim().replace(/\/$/, '')
  const query = version ? `?v=${version}` : ''
  return `${base}/api/public/qris.png${query}`
}

async function readQrisRowFromDb(includeImage = false) {
  try {
    return await prisma.depotProfile.findUnique({
      where: { id: 'depot' },
      select: {
        qrisMerchantName: true,
        qrisUpdatedAt: true,
        ...(includeImage ? { qrisImageDataUrl: true } : {}),
      },
    })
  } catch (error) {
    console.error('[qris] gagal membaca konfigurasi QRIS dari database:', error?.message)
    return null
  }
}

export async function getQrisMerchantName() {
  const row = await readQrisRowFromDb(false)
  return normalizeQrisMerchantName(row?.qrisMerchantName)
}

export async function getQrisPublicMeta() {
  const row = await readQrisRowFromDb(false)
  const version = row?.qrisUpdatedAt ? new Date(row.qrisUpdatedAt).getTime() : null
  return {
    qrisMerchantName: normalizeQrisMerchantName(row?.qrisMerchantName),
    hasCustomQris: Boolean(row?.qrisUpdatedAt),
    qrisVersion: Number.isFinite(version) ? version : null,
  }
}

export async function loadQrisAsset() {
  const dbRow = await readQrisRowFromDb(true)
  const merchantName = normalizeQrisMerchantName(dbRow?.qrisMerchantName)

  if (dbRow?.qrisImageDataUrl) {
    const parsed = parseQrisDataUrl(dbRow.qrisImageDataUrl)
    if (parsed) {
      return {
        buffer: parsed.buffer,
        mimeType: parsed.mimeType,
        fileName: mimeToQrisFileName(parsed.mimeType),
        source: 'database',
        merchantName,
        updatedAt: dbRow.qrisUpdatedAt ?? null,
      }
    }
  }

  const candidatePaths = [
    path.resolve(process.cwd(), 'storage/qris.png'),
    path.resolve(process.cwd(), 'backend/storage/qris.png'),
    path.resolve(process.cwd(), '../frontend/public/qris.png'),
    path.resolve(process.cwd(), 'frontend/public/qris.png'),
    path.resolve('storage/qris.png'),
    path.resolve('backend/storage/qris.png'),
  ]

  for (const filePath of candidatePaths) {
    if (fs.existsSync(filePath)) {
      try {
        return {
          buffer: fs.readFileSync(filePath),
          mimeType: 'image/png',
          fileName: 'qris.png',
          source: 'disk',
          merchantName,
          updatedAt: dbRow?.qrisUpdatedAt ?? null,
        }
      } catch (error) {
        console.error('[qris] gagal membaca file QRIS:', filePath, error?.message)
      }
    }
  }

  return null
}

export async function loadQrisBuffer() {
  const asset = await loadQrisAsset()
  return asset?.buffer ?? null
}
