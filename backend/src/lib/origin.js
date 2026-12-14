import { env } from '../config/env.js'

export const PRODUCTION_PRIMARY_ORIGIN = 'https://tirta-mandiri.boday.web.id'
const LEGACY_VERCEL_ORIGIN = 'https://capstone-asah-2026.vercel.app'

/** Normalisasi origin URL: rapikan spasi dan hapus trailing slash. */
export function normalizeOrigin(value) {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim().replace(/\/+$/, '')
  if (!trimmed) return ''
  try {
    return new URL(trimmed).origin
  } catch {
    return trimmed
  }
}

export function parseOriginList(raw) {
  return [...new Set(String(raw ?? '').split(',').map(normalizeOrigin).filter(Boolean))]
}

/**
 * Daftar origin tepercaya untuk CORS dan Better Auth.
 *
 * Di produksi, domain kustom utama selalu ikut diterima bersama `CLIENT_ORIGIN`
 * agar pergantian domain maupun fallback `.vercel.app` tidak memblokir login/CORS.
 */
export function getTrustedOrigins() {
  const configured = parseOriginList(env.CLIENT_ORIGIN)
  if (env.NODE_ENV !== 'production') {
    return configured
  }

  const extras = [
    PRODUCTION_PRIMARY_ORIGIN,
    LEGACY_VERCEL_ORIGIN,
    normalizeOrigin(env.BETTER_AUTH_URL),
  ]

  if (process.env.VERCEL_URL) {
    extras.push(normalizeOrigin(`https://${process.env.VERCEL_URL}`))
  }

  return [...new Set([...configured, ...extras.filter(Boolean)])]
}

export function isAllowedCorsOrigin(origin) {
  if (!origin) return true
  const normalized = normalizeOrigin(origin)
  if (!normalized) return false
  return getTrustedOrigins().includes(normalized)
}

/**
 * Origin utama untuk membangun tautan publik (lacak pesanan, QRIS, redirect).
 * Di produksi, utamakan domain kustom aktif meski env masih berisi domain lama.
 */
export function getPrimaryWebOrigin() {
  const configured = parseOriginList(env.CLIENT_ORIGIN)
  if (configured.includes(PRODUCTION_PRIMARY_ORIGIN)) {
    return PRODUCTION_PRIMARY_ORIGIN
  }

  if (env.NODE_ENV === 'production') {
    const nonLegacy = configured.filter((origin) => origin !== LEGACY_VERCEL_ORIGIN)
    return nonLegacy[0] || PRODUCTION_PRIMARY_ORIGIN
  }

  return configured[0] || ''
}

export function getAuthBaseUrl() {
  const configured = normalizeOrigin(env.BETTER_AUTH_URL)
  if (
    env.NODE_ENV === 'production' &&
    (!configured ||
      configured === 'http://localhost:4000' ||
      configured === LEGACY_VERCEL_ORIGIN)
  ) {
    return PRODUCTION_PRIMARY_ORIGIN
  }
  return configured || env.BETTER_AUTH_URL
}

export function getOpenRouterAppUrl() {
  const configured = env.OPENROUTER_APP_URL?.trim().replace(/\/+$/, '') || ''
  if (
    env.NODE_ENV === 'production' &&
    (!configured || configured === LEGACY_VERCEL_ORIGIN)
  ) {
    return PRODUCTION_PRIMARY_ORIGIN
  }
  return configured
}
