import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/**
 * Penentuan lokasi penyimpanan berkas.
 *
 * Di platform serverless (Vercel/Lambda) filesystem proyek bersifat READ-ONLY,
 * jadi berkas harus ditulis ke direktori sementara (`os.tmpdir()`).
 *
 * Konsekuensi yang perlu diketahui: pada serverless, berkas di direktori
 * sementara TIDAK bertahan antar-invocation dan tidak dibagi antar-instance.
 * Untuk produksi, gunakan object storage (Vercel Blob / S3 / Supabase Storage).
 */

export const isServerless = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY,
)

export function resolveStorageDir(configuredDir) {
  const relative = String(configuredDir || 'storage').replace(/^\.\//, '')
  const base = isServerless ? path.join(os.tmpdir(), 'depot-storage') : process.cwd()
  const resolved = path.resolve(base, relative)

  fs.mkdirSync(resolved, { recursive: true })

  return resolved
}

/** Batas ukuran unggahan yang aman di platform serverless (batas Vercel 4,5 MB). */
export function effectiveUploadLimit(configured) {
  if (!isServerless) return configured
  return Math.min(configured, 4 * 1024 * 1024)
}
