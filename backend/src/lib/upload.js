import crypto from 'node:crypto'
import path from 'node:path'

import multer from 'multer'

import { env } from '../config/env.js'
import { ApiError } from './errors.js'
import { effectiveUploadLimit, resolveStorageDir } from './storage-path.js'

const storageRoot = resolveStorageDir(env.PROOF_STORAGE_DIR)

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp'])

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, storageRoot)
  },
  filename: (req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase().slice(0, 10)
    cb(null, `${crypto.randomUUID()}${extension}`)
  },
})

function fileFilter(req, file, cb) {
  if (!ALLOWED_MIME.has(file.mimetype)) {
    cb(ApiError.unprocessable('Format berkas harus JPEG, PNG, atau WebP.'))
    return
  }

  cb(null, true)
}

export const maxProofSizeBytes = effectiveUploadLimit(env.MAX_PROOF_SIZE_BYTES)

export const uploadProof = multer({
  storage,
  fileFilter,
  limits: { fileSize: maxProofSizeBytes, files: 1 },
}).single('proof')

export const uploadNotePhoto = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: { fileSize: maxProofSizeBytes, files: 1 },
}).single('photo')

export function proofAbsolutePath(storageKey) {
  const resolved = path.resolve(storageRoot, storageKey)
  if (!resolved.startsWith(storageRoot)) {
    throw ApiError.badRequest('Lokasi berkas tidak valid.')
  }
  return resolved
}