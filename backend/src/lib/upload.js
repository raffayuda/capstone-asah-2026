import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import multer from 'multer'

import { env } from '../config/env.js'
import { ApiError } from './errors.js'

const storageRoot = path.resolve(process.cwd(), env.PROOF_STORAGE_DIR)
fs.mkdirSync(storageRoot, { recursive: true })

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

export const uploadProof = multer({
  storage,
  fileFilter,
  limits: { fileSize: env.MAX_PROOF_SIZE_BYTES, files: 1 },
}).single('proof')

export function proofAbsolutePath(storageKey) {
  const resolved = path.resolve(storageRoot, storageKey)
  if (!resolved.startsWith(storageRoot)) {
    throw ApiError.badRequest('Lokasi berkas tidak valid.')
  }
  return resolved
}