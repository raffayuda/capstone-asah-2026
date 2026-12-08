import path from 'node:path'

import { extractText, getDocumentProxy } from 'unpdf'

import { ApiError } from '../errors.js'
import { prisma } from '../prisma.js'
import { splitTextIntoChunks, syncRagIndex } from './rag.js'

/**
 * Pengelolaan dokumen pengetahuan kustom untuk sistem RAG
 * (unggah PDF/TXT/MD/CSV atau input teks manual, chunking, dan sinkronisasi ke FAISS).
 */

export const MAX_RAG_DOC_BYTES = 3 * 1024 * 1024
const ALLOWED_TEXT_EXT = new Set(['.txt', '.md', '.csv', '.json', '.log'])

function isPdfBuffer(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-'
}

function normalizeExtractedText(text) {
  return String(text ?? '')
    .replace(/\u0000/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 30000)
}

export async function extractDocumentText({ file = null, rawText = null } = {}) {
  if (file?.buffer) {
    const ext = path.extname(file.originalname || '').toLowerCase()
    const mime = String(file.mimetype || '').toLowerCase()
    const looksPdf = ext === '.pdf' || mime === 'application/pdf' || isPdfBuffer(file.buffer)

    if (looksPdf) {
      if (!isPdfBuffer(file.buffer)) {
        throw ApiError.unprocessable('Berkas PDF tidak valid atau header berkas bukan PDF asli.')
      }
      try {
        const pdf = await getDocumentProxy(new Uint8Array(file.buffer))
        const parsed = await extractText(pdf, { mergePages: true })
        const extracted = normalizeExtractedText(
          Array.isArray(parsed?.text) ? parsed.text.join('\n') : parsed?.text,
        )
        if (extracted.length < 20) {
          throw ApiError.unprocessable(
            'PDF tidak mengandung teks yang dapat diekstrak (jika PDF hasil scan foto, silakan tempelkan teksnya secara manual).',
          )
        }
        return {
          text: extracted,
          fileName: String(file.originalname || 'dokumen.pdf').slice(0, 160),
          mimeType: 'application/pdf',
        }
      } catch (error) {
        if (error instanceof ApiError) throw error
        throw ApiError.unprocessable(`Gagal membaca isi PDF: ${error?.message || 'berkas rusak'}.`)
      }
    }

    if (ALLOWED_TEXT_EXT.has(ext) || mime.startsWith('text/')) {
      const decoded = normalizeExtractedText(file.buffer.toString('utf8'))
      if (decoded.length < 20) {
        throw ApiError.unprocessable('Isi dokumen terlalu singkat (minimal 20 karakter).')
      }
      return {
        text: decoded,
        fileName: String(file.originalname || 'dokumen.txt').slice(0, 160),
        mimeType: mime || 'text/plain',
      }
    }

    throw ApiError.unprocessable('Format berkas belum didukung. Gunakan berkas PDF, TXT, MD, atau CSV.')
  }

  const text = normalizeExtractedText(rawText)
  if (text.length < 20) {
    throw ApiError.unprocessable('Isi teks dokumen minimal 20 karakter.')
  }

  return {
    text,
    fileName: null,
    mimeType: 'text/plain',
  }
}

function serializeDocument(doc) {
  return {
    id: doc.id,
    title: doc.title,
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    chunkCount: doc.chunkCount,
    charCount: doc.content?.length ?? 0,
    preview: String(doc.content ?? '').slice(0, 180),
    isActive: doc.isActive,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    uploadedBy: doc.uploadedBy ?? null,
  }
}

export async function listRagDocuments() {
  if (!prisma?.aiCustomDocument) return []
  const rows = await prisma.aiCustomDocument.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      uploadedBy: { select: { id: true, name: true, username: true } },
    },
  })
  return rows.map(serializeDocument)
}

export async function createRagDocument({ title, rawText = null, file = null, uploadedById = null }) {
  const cleanTitle = String(title ?? '').trim() || (file?.originalname ? path.parse(file.originalname).name : '')
  if (cleanTitle.length < 2 || cleanTitle.length > 160) {
    throw ApiError.unprocessable('Judul dokumen wajib diisi (2 hingga 160 karakter).')
  }

  const { text, fileName, mimeType } = await extractDocumentText({ file, rawText })
  const chunks = splitTextIntoChunks(text)

  const doc = await prisma.aiCustomDocument.create({
    data: {
      title: cleanTitle,
      fileName,
      mimeType,
      content: text,
      chunkCount: chunks.length,
      isActive: true,
      uploadedById: uploadedById || null,
    },
    include: {
      uploadedBy: { select: { id: true, name: true, username: true } },
    },
  })

  const sync = await syncRagIndex()

  return {
    document: serializeDocument(doc),
    sync,
  }
}

export async function deleteRagDocument(id) {
  const existing = await prisma.aiCustomDocument.findUnique({ where: { id } })
  if (!existing) {
    throw ApiError.notFound('Dokumen knowledge base tidak ditemukan.')
  }

  await prisma.aiCustomDocument.delete({ where: { id } })
  const sync = await syncRagIndex()

  return {
    deletedId: id,
    sync,
  }
}
