import crypto from 'node:crypto'

import axios from 'axios'

import { env } from '../../config/env.js'
import { prisma } from '../prisma.js'
import { normalizeQrisMerchantName } from '../qris.js'
import { formatOpeningHours, formatRupiah, loadKnowledgeBase } from './knowledge.js'
import { createEmbedding } from './openrouter.js'

/**
 * Sistem RAG (Retrieval-Augmented Generation) berbasis embedding OpenRouter
 * + FAISS Vector Database (services/message-classifier) + cache persisten PostgreSQL.
 */

function sha256(text) {
  return crypto.createHash('sha256').update(String(text ?? ''), 'utf8').digest('hex')
}

export function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length === 0 || vecA.length !== vecB.length) {
    return 0
  }
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < vecA.length; i += 1) {
    const a = Number(vecA[i]) || 0
    const b = Number(vecB[i]) || 0
    dot += a * b
    normA += a * a
    normB += b * b
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB)
  return denom > 0 ? dot / denom : 0
}

export function splitTextIntoChunks(
  text,
  { chunkSize = 700, overlap = 100, maxChunks = 40 } = {},
) {
  const clean = String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 30000)

  if (!clean) return []
  if (clean.length <= chunkSize) return [clean]

  const chunks = []
  let start = 0

  while (start < clean.length && chunks.length < maxChunks) {
    let end = Math.min(start + chunkSize, clean.length)
    if (end < clean.length) {
      const slice = clean.slice(start, end)
      const minSnap = Math.floor(chunkSize * 0.55)
      const candidates = [
        slice.lastIndexOf('\n\n'),
        slice.lastIndexOf('\n'),
        slice.lastIndexOf('. '),
        slice.lastIndexOf(' '),
      ]
      const snap = candidates.find((idx) => idx >= minSnap)
      if (snap !== undefined && snap > 0) {
        end = start + snap + (slice[snap] === '.' ? 1 : 0)
      }
    }

    const piece = clean.slice(start, end).trim()
    if (piece) chunks.push(piece)
    if (end >= clean.length) break
    start = Math.max(start + 1, end - overlap)
  }

  return chunks
}

export function buildKnowledgeChunks(knowledge) {
  const {
    profile,
    products = [],
    faqs = [],
    latestWaterCheck,
    customDocuments = [],
  } = knowledge || {}
  const chunks = []

  const profileLines = []
  if (profile?.name) profileLines.push(`Nama depot: ${profile.name}`)
  if (profile?.tagline) profileLines.push(`Tagline: ${profile.tagline}`)
  if (profile?.description) profileLines.push(`Deskripsi: ${profile.description}`)
  profileLines.push(`Alamat: ${profile?.address?.trim() || 'belum diisi pemilik depot'}`)
  profileLines.push(`Telepon: ${profile?.phone?.trim() || 'belum diisi pemilik depot'}`)
  profileLines.push(`WhatsApp: ${profile?.whatsapp?.trim() || 'belum diisi pemilik depot'}`)
  profileLines.push(`Email: ${profile?.email?.trim() || 'belum diisi pemilik depot'}`)
  profileLines.push(`Instagram: ${profile?.instagram?.trim() || 'belum diisi pemilik depot'}`)
  profileLines.push(`Pembayaran QRIS Non-Tunai: A/N ${normalizeQrisMerchantName(profile?.qrisMerchantName)}`)
  const profileContent = profileLines.join('\n')
  chunks.push({
    id: 'PROFILE:depot',
    sourceType: 'PROFILE',
    sourceId: 'depot',
    title: 'Profil & Kontak Resmi Depot',
    content: profileContent,
    contentHash: sha256(`PROFILE|${profileContent}`),
  })

  const hours = formatOpeningHours(profile?.openingHours)
  const hoursContent = hours
    ? `Jam operasional depot: ${hours}`
    : 'Jam operasional depot belum diisi pemilik; arahkan pelanggan menghubungi kontak resmi depot.'
  chunks.push({
    id: 'HOURS:depot',
    sourceType: 'HOURS',
    sourceId: 'depot',
    title: 'Jam Operasional Depot',
    content: hoursContent,
    contentHash: sha256(`HOURS|${hoursContent}`),
  })

  for (let i = 0; i < products.length; i += 1) {
    const p = products[i]
    const sid = p.id || `idx_${i}`
    const content = `Produk / Layanan: ${p.name}. Harga: ${formatRupiah(p.price)}.${p.description ? ` Keterangan: ${p.description}` : ''}`
    chunks.push({
      id: `PRODUCT:${sid}`,
      sourceType: 'PRODUCT',
      sourceId: sid,
      title: `Layanan & Harga: ${p.name}`,
      content,
      contentHash: sha256(`PRODUCT|${p.name}|${content}`),
    })
  }

  for (let i = 0; i < faqs.length; i += 1) {
    const f = faqs[i]
    const sid = f.id || `idx_${i}`
    const content = `Pertanyaan FAQ: ${f.question}\nJawaban resmi: ${f.answer}`
    chunks.push({
      id: `FAQ:${sid}`,
      sourceType: 'FAQ',
      sourceId: sid,
      title: `FAQ: ${String(f.question).slice(0, 120)}`,
      content,
      contentHash: sha256(`FAQ|${content}`),
    })
  }

  if (latestWaterCheck) {
    const checkedDate = new Date(latestWaterCheck.checkedAt).toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
    const metrics = [
      latestWaterCheck.ph != null ? `pH ${latestWaterCheck.ph}` : null,
      latestWaterCheck.tdsPpm != null ? `TDS ${latestWaterCheck.tdsPpm} ppm` : null,
    ]
      .filter(Boolean)
      .join(', ')
    const waterContent = `Pemeriksaan kualitas air terbaru (${checkedDate}): status ${latestWaterCheck.riskStatus}${metrics ? `, hasil ukur ${metrics}` : ''}.`
    chunks.push({
      id: 'WATER_CHECK:latest',
      sourceType: 'WATER_CHECK',
      sourceId: latestWaterCheck.id || 'latest',
      title: 'Pemeriksaan Kualitas Air Terbaru',
      content: waterContent,
      contentHash: sha256(`WATER_CHECK|${waterContent}`),
    })
  }

  for (let i = 0; i < customDocuments.length; i += 1) {
    const doc = customDocuments[i]
    const docId = doc.id || `doc_${i}`
    const pieces = splitTextIntoChunks(doc.content)
    for (let j = 0; j < pieces.length; j += 1) {
      const piece = pieces[j]
      const title = pieces.length > 1 ? `${doc.title} (Bagian ${j + 1}/${pieces.length})` : doc.title
      chunks.push({
        id: `DOC:${docId}:${j}`,
        sourceType: 'DOCUMENT',
        sourceId: docId,
        title,
        content: piece,
        contentHash: sha256(`DOCUMENT|${title}|${piece}`),
      })
    }
  }

  return chunks
}

function getSourceTypesForIntent(label) {
  if (label === 'harga_produk' || label === 'pemesanan') {
    return ['PRODUCT', 'PROFILE', 'HOURS', 'FAQ', 'DOCUMENT']
  }
  if (label === 'jam_operasional') {
    return ['HOURS', 'PROFILE', 'DOCUMENT']
  }
  if (label === 'keluhan') {
    return ['FAQ', 'PROFILE', 'WATER_CHECK', 'DOCUMENT']
  }
  return null
}

function getServiceBaseUrl() {
  return env.AI_SERVICE_URL?.trim() ? env.AI_SERVICE_URL.replace(/\/$/, '') : null
}

async function syncChunksToFaiss(storedChunks, versionHash) {
  const baseUrl = getServiceBaseUrl()
  if (!baseUrl) return null

  const validChunks = storedChunks.filter((c) => Array.isArray(c.embedding) && c.embedding.length > 0)
  if (validChunks.length === 0) return null

  try {
    const response = await axios.post(
      `${baseUrl}/rag/sync`,
      {
        version_hash: versionHash,
        chunks: validChunks.map((c) => ({
          chunk_id: c.id,
          source_type: c.sourceType,
          source_id: c.sourceId,
          title: c.title,
          content: c.content,
          embedding: c.embedding,
        })),
      },
      {
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        timeout: env.RAG_TIMEOUT_MS,
      },
    )
    return response.data
  } catch (error) {
    console.warn('[rag] gagal sinkronisasi ke FAISS:', error?.response?.status || error?.message)
    return null
  }
}

export async function syncRagIndex({ force = false, knowledge: providedKnowledge = null } = {}) {
  if (!prisma?.aiKnowledgeChunk) {
    return { synced: false, reason: 'Prisma aiKnowledgeChunk tidak tersedia.' }
  }

  const knowledge = providedKnowledge ?? (await loadKnowledgeBase())
  const chunks = buildKnowledgeChunks(knowledge)
  const versionHash = sha256(chunks.map((c) => c.contentHash).join('|'))

  const existingRows = await prisma.aiKnowledgeChunk.findMany()
  const byId = new Map(existingRows.map((row) => [row.id, row]))

  const targetModel = env.OPENROUTER_EMBEDDING_MODEL
  const toEmbed = chunks.filter((chunk) => {
    if (force) return true
    const prev = byId.get(chunk.id)
    return (
      !prev ||
      prev.contentHash !== chunk.contentHash ||
      !Array.isArray(prev.embedding) ||
      prev.embedding.length === 0
    )
  })

  let updatedChunks = 0
  let usedEmbeddingModel = targetModel

  if (toEmbed.length > 0) {
    const embedded = await createEmbedding(
      toEmbed.map((c) => `${c.title}\n${c.content}`),
      { model: targetModel },
    )
    if (embedded?.vectors?.length === toEmbed.length) {
      usedEmbeddingModel = embedded.model
      for (let i = 0; i < toEmbed.length; i += 1) {
        const chunk = toEmbed[i]
        const vector = embedded.vectors[i]
        await prisma.aiKnowledgeChunk.upsert({
          where: { id: chunk.id },
          update: {
            sourceType: chunk.sourceType,
            sourceId: chunk.sourceId,
            title: chunk.title,
            content: chunk.content,
            contentHash: chunk.contentHash,
            embedding: vector,
            embeddingModel: embedded.model,
          },
          create: {
            id: chunk.id,
            sourceType: chunk.sourceType,
            sourceId: chunk.sourceId,
            title: chunk.title,
            content: chunk.content,
            contentHash: chunk.contentHash,
            embedding: vector,
            embeddingModel: embedded.model,
          },
        })
        updatedChunks += 1
      }
    }
  }

  const activeIds = chunks.map((c) => c.id)
  if (activeIds.length > 0) {
    await prisma.aiKnowledgeChunk.deleteMany({ where: { id: { notIn: activeIds } } })
  }

  const allStored = await prisma.aiKnowledgeChunk.findMany({ orderBy: { id: 'asc' } })
  const faissState = await syncChunksToFaiss(allStored, versionHash)

  return {
    synced: true,
    totalChunks: allStored.length,
    updatedChunks,
    embeddingModel: allStored[0]?.embeddingModel || usedEmbeddingModel,
    versionHash,
    vectorBackend: faissState ? 'faiss' : 'postgres_cosine_fallback',
    faiss: faissState,
  }
}

async function queryFaiss(queryVector, { topK, sourceTypes, cachedRows, versionHash }) {
  const baseUrl = getServiceBaseUrl()
  if (!baseUrl) return null

  const callSearch = async () =>
    axios.post(
      `${baseUrl}/rag/search`,
      {
        query_embedding: queryVector,
        top_k: topK,
        ...(sourceTypes ? { source_types: sourceTypes } : {}),
      },
      {
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        timeout: env.RAG_TIMEOUT_MS,
      },
    )

  try {
    let res = await callSearch()
    if (!res.data?.indexed || res.data?.version_hash !== versionHash) {
      await syncChunksToFaiss(cachedRows, versionHash)
      res = await callSearch()
    }
    if (res.data?.indexed && Array.isArray(res.data?.matches)) {
      return res.data
    }
  } catch (error) {
    console.warn('[rag] pencarian FAISS gagal, fallback lokal DB:', error?.response?.status || error?.message)
  }

  return null
}

function queryLocalCosine(queryVector, cachedRows, { topK, sourceTypes }) {
  const allowed = sourceTypes ? new Set(sourceTypes) : null
  const scored = cachedRows
    .filter((row) => Array.isArray(row.embedding) && row.embedding.length === queryVector.length)
    .filter((row) => !allowed || allowed.has(row.sourceType))
    .map((row) => ({
      chunk_id: row.id,
      source_type: row.sourceType,
      source_id: row.sourceId,
      title: row.title,
      content: row.content,
      score: Number(cosineSimilarity(queryVector, row.embedding).toFixed(4)),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)

  return scored
}

export async function retrieveRagContext({
  query,
  label = null,
  knowledge = null,
  topK = env.RAG_TOP_K,
} = {}) {
  if (!env.RAG_ENABLED || !query?.trim() || !prisma?.aiKnowledgeChunk) {
    return { usedRag: false, backend: 'disabled', matches: [], text: '', sources: [] }
  }

  try {
    let cachedRows = await prisma.aiKnowledgeChunk.findMany({ orderBy: { id: 'asc' } })
    const liveChunks = knowledge ? buildKnowledgeChunks(knowledge) : null
    const liveHash = liveChunks ? sha256(liveChunks.map((c) => c.contentHash).join('|')) : null
    const cachedHash = sha256(cachedRows.map((c) => c.contentHash).join('|'))

    if (cachedRows.length === 0 || (liveHash && liveHash !== cachedHash)) {
      await syncRagIndex({ knowledge })
      cachedRows = await prisma.aiKnowledgeChunk.findMany({ orderBy: { id: 'asc' } })
    }

    const validCached = cachedRows.filter((r) => Array.isArray(r.embedding) && r.embedding.length > 0)
    if (validCached.length === 0) {
      return { usedRag: false, backend: 'no_embeddings', matches: [], text: '', sources: [] }
    }

    const embModel = validCached[0].embeddingModel || env.OPENROUTER_EMBEDDING_MODEL
    const queryEmb = await createEmbedding(query, { model: embModel })
    if (!queryEmb?.vectors?.[0]) {
      return { usedRag: false, backend: 'embedding_unavailable', matches: [], text: '', sources: [] }
    }

    const queryVector = queryEmb.vectors[0]
    const sourceTypes = getSourceTypesForIntent(label)
    const versionHash = liveHash || cachedHash

    const faissResult = await queryFaiss(queryVector, {
      topK,
      sourceTypes,
      cachedRows: validCached,
      versionHash,
    })

    const matches = faissResult
      ? faissResult.matches
      : queryLocalCosine(queryVector, validCached, { topK, sourceTypes })

    const backend = faissResult ? 'faiss' : 'postgres_cosine_fallback'
    const text = matches
      .map((m, idx) => `${idx + 1}. [${m.title} | skor ${Number(m.score).toFixed(2)}]\n${m.content}`)
      .join('\n\n')

    return {
      usedRag: matches.length > 0,
      backend,
      embeddingModel: embModel,
      matches: matches.map((m) => ({
        chunkId: m.chunk_id,
        sourceType: m.source_type,
        title: m.title,
        score: m.score,
      })),
      text,
      sources: matches.map((m) => `RAG:${m.title} (${Number(m.score).toFixed(2)})`),
    }
  } catch (error) {
    console.warn('[rag] retrieve error:', error?.message)
    return { usedRag: false, backend: 'error_fallback', matches: [], text: '', sources: [] }
  }
}

export async function getRagStatus() {
  const rows = prisma?.aiKnowledgeChunk
    ? await prisma.aiKnowledgeChunk.findMany({
        select: { id: true, sourceType: true, title: true, embeddingModel: true, updatedAt: true },
        orderBy: { id: 'asc' },
      })
    : []

  const baseUrl = getServiceBaseUrl()
  let faiss = null
  if (baseUrl) {
    try {
      const res = await axios.get(`${baseUrl}/rag/status`, {
        timeout: Math.min(env.RAG_TIMEOUT_MS, 4000),
      })
      faiss = res.data
    } catch (error) {
      faiss = { available: false, error: error?.message }
    }
  }

  return {
    enabled: env.RAG_ENABLED,
    embeddingModel: rows[0]?.embeddingModel || env.OPENROUTER_EMBEDDING_MODEL,
    storedChunks: rows.length,
    chunks: rows,
    faiss,
  }
}
