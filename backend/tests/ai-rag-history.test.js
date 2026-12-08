import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import http from 'node:http'
import { after, before, describe, test } from 'node:test'

const runId = randomUUID().slice(0, 8)
const testSessionStaff = `staff-rag-${runId}`
const testSessionPublic = `public-rag-${runId}`

let faissState = { indexed: false, version_hash: null, dimension: null, chunks: [] }
let faissHealthy = true
let lastSystemPrompt = ''

const MINI_TEST_PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/MediaBox[0 0 612 792]/Parent 2 0 R/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>endobj\n4 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n5 0 obj<</Length 65>>stream\nBT /F1 12 Tf 72 720 Td (SOP garansi galon Tirta Mandiri berlaku 24 jam) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000056 00000 n \n0000000111 00000 n \n0000000226 00000 n \n0000000294 00000 n \ntrailer<</Size 6/Root 1 0 R>>\nstartxref\n409\n%%EOF',
)

function embedTextVector(text) {
  const lower = String(text ?? '').toLowerCase()
  if (/harga|galon|isi ulang|produk|ro|bio/.test(lower)) return [1, 0, 0, 0]
  if (/buka|tutup|jam|minggu|senin|operasional/.test(lower)) return [0, 1, 0, 0]
  if (/bocor|rusak|keluhan|komplain|tukar|garansi|sop/.test(lower)) return [0, 0, 1, 0]
  return [0, 0, 0, 1]
}

function dotCosine(a, b) {
  let s = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i += 1) {
    s += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  const d = Math.sqrt(na) * Math.sqrt(nb)
  return d > 0 ? s / d : 0
}

const mockUpstream = http.createServer(async (req, res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const payload = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')

  if (req.url === '/embeddings') {
    const inputs = Array.isArray(payload.input) ? payload.input : [payload.input]
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(
      JSON.stringify({
        model: payload.model || 'nvidia/nemotron-3.5-embed-1b:free',
        data: inputs.map((item, idx) => ({ index: idx, embedding: embedTextVector(item) })),
      }),
    )
    return
  }

  if (req.url === '/chat/completions') {
    const sys = payload.messages?.find((m) => m.role === 'system')?.content || ''
    lastSystemPrompt = sys
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(
      JSON.stringify({
        model: 'mock/rag-chat-model',
        choices: [
          {
            message: { role: 'assistant', content: 'Informasi depot telah diambil melalui sistem RAG.' },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 45, completion_tokens: 12, total_tokens: 57 },
      }),
    )
    return
  }

  if (req.url === '/classify') {
    const text = String(payload.text || '').toLowerCase()
    const label = /bocor|komplain|keluhan/.test(text) ? 'keluhan' : 'harga_produk'
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ label, confidence: 0.94, needs_clarification: false }))
    return
  }

  if (!faissHealthy && req.url.startsWith('/rag')) {
    res.writeHead(503, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ detail: 'FAISS temporarily offline' }))
    return
  }

  if (req.url === '/rag/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(
      JSON.stringify({
        vector_backend: 'faiss',
        index_type: 'IndexFlatIP',
        indexed: faissState.indexed,
        total_chunks: faissState.chunks.length,
        dimension: faissState.dimension,
        version_hash: faissState.version_hash,
      }),
    )
    return
  }

  if (req.url === '/rag/sync') {
    const list = Array.isArray(payload.chunks) ? payload.chunks : []
    faissState = {
      indexed: list.length > 0,
      version_hash: payload.version_hash ?? null,
      dimension: list[0]?.embedding?.length ?? null,
      chunks: list,
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(
      JSON.stringify({
        vector_backend: 'faiss',
        index_type: 'IndexFlatIP',
        indexed: faissState.indexed,
        total_chunks: faissState.chunks.length,
        dimension: faissState.dimension,
        version_hash: faissState.version_hash,
      }),
    )
    return
  }

  if (req.url === '/rag/search') {
    if (!faissState.indexed) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ indexed: false, vector_backend: 'faiss', matches: [] }))
      return
    }
    const q = payload.query_embedding || []
    const topK = payload.top_k || 4
    const allowed = Array.isArray(payload.source_types) ? new Set(payload.source_types) : null
    const matches = faissState.chunks
      .filter((c) => !allowed || allowed.has(c.source_type))
      .map((c) => ({
        chunk_id: c.chunk_id,
        source_type: c.source_type,
        source_id: c.source_id ?? null,
        title: c.title,
        content: c.content,
        score: Number(dotCosine(q, c.embedding).toFixed(4)),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK)

    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(
      JSON.stringify({
        indexed: true,
        vector_backend: 'faiss',
        dimension: faissState.dimension,
        version_hash: faissState.version_hash,
        matches,
      }),
    )
    return
  }

  if (req.url === '/model-info') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ model_loaded: true, selected_model: 'tfidf_word12_logreg' }))
    return
  }

  if (req.url === '/depot-model-info') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ water_image: { selected_model: 'logistic_regression' } }))
    return
  }

  res.writeHead(404).end()
})

await new Promise((resolve) => mockUpstream.listen(0, '127.0.0.1', resolve))
const mockPort = mockUpstream.address().port
const mockBase = `http://127.0.0.1:${mockPort}`

process.env.NODE_ENV = 'test'
process.env.SEED_DEMO_DATA = 'false'
process.env.OPENROUTER_API_KEY = 'test-rag-key'
process.env.OPENROUTER_MODEL = 'mock/rag-chat-model'
process.env.OPENROUTER_BASE_URL = mockBase
process.env.OPENROUTER_EMBEDDING_MODEL = 'nvidia/nemotron-3.5-embed-1b:free'
process.env.AI_SERVICE_URL = mockBase
process.env.ML_SERVICE_URL = mockBase
process.env.RAG_ENABLED = 'true'

const { default: request } = await import('supertest')
const { createApp } = await import('../src/app.js')
const { prisma } = await import('../src/lib/prisma.js')
const { createInternalUser } = await import('../src/lib/auth-config.js')
const {
  buildKnowledgeChunks,
  cosineSimilarity,
  retrieveRagContext,
  splitTextIntoChunks,
} = await import('../src/lib/ai/rag.js')

const app = createApp()

const ownerAccount = {
  name: 'Pemilik RAG Uji',
  email: `owner-rag-${runId}@test.local`,
  username: `ownerrag${runId}`,
  password: 'owner12345',
  role: 'OWNER',
}

const staffAccount = {
  name: 'Kasir RAG Uji',
  email: `staff-rag-${runId}@test.local`,
  username: `staffrag${runId}`,
  password: 'staff12345',
  role: 'STAFF',
}

let accounts
let originalChunks = []
const createdDocIds = []

before(async () => {
  originalChunks = await prisma.aiKnowledgeChunk.findMany()
  const owner = await createInternalUser(ownerAccount)
  const staff = await createInternalUser(staffAccount)
  accounts = { owner, staff }
})

after(async () => {
  if (createdDocIds.length > 0) {
    await prisma.aiCustomDocument.deleteMany({ where: { id: { in: createdDocIds } } }).catch(() => {})
  }
  await prisma.aiInteractionLog.deleteMany({
    where: {
      OR: [
        { sessionId: { in: [testSessionStaff, testSessionPublic] } },
        { userId: { in: [accounts.owner.id, accounts.staff.id] } },
      ],
    },
  })

  await prisma.aiKnowledgeChunk.deleteMany()
  for (const row of originalChunks) {
    const { updatedAt, ...rest } = row
    await prisma.aiKnowledgeChunk.create({ data: rest })
  }

  const ids = [accounts.owner.id, accounts.staff.id]
  await prisma.session.deleteMany({ where: { userId: { in: ids } } })
  await prisma.account.deleteMany({ where: { userId: { in: ids } } })
  await prisma.user.deleteMany({ where: { id: { in: ids } } })
  await prisma.$disconnect()
  await new Promise((resolve) => mockUpstream.close(resolve))
})

describe('RAG Embedding, FAISS, AI History & ML Overview', () => {
  test('cosineSimilarity dan buildKnowledgeChunks bekerja deterministik', () => {
    assert.equal(Number(cosineSimilarity([1, 0], [1, 0]).toFixed(4)), 1)
    assert.equal(cosineSimilarity([1, 0], [0, 1]), 0)

    const chunks = buildKnowledgeChunks({
      profile: { name: 'Depot Tirta Mandiri', address: 'Jl. Melati' },
      products: [{ id: 'p1', name: 'Galon RO', price: 6000 }],
      faqs: [{ id: 'f1', question: 'Jam buka?', answer: '07:00-20:00' }],
    })
    assert.ok(chunks.some((c) => c.sourceType === 'PRODUCT'))
    assert.ok(chunks.some((c) => c.sourceType === 'FAQ'))
  })

  test('owner menyinkronkan indeks RAG ke FAISS dan tersimpan di PostgreSQL', async () => {
    const staffAgent = request.agent(app)
    await staffAgent.post('/api/auth/sign-in/email').send({ email: staffAccount.email, password: staffAccount.password }).expect(200)
    await staffAgent.post('/api/ai/rag/reindex').expect(403)

    const ownerAgent = request.agent(app)
    await ownerAgent.post('/api/auth/sign-in/email').send({ email: ownerAccount.email, password: ownerAccount.password }).expect(200)

    const syncRes = await ownerAgent.post('/api/ai/rag/reindex').expect(200)
    assert.equal(syncRes.body.data.synced, true)
    assert.equal(syncRes.body.data.vectorBackend, 'faiss')
    assert.ok(syncRes.body.data.totalChunks >= 2)

    const statusRes = await ownerAgent.get('/api/ai/rag/status').expect(200)
    assert.equal(statusRes.body.data.enabled, true)
    assert.equal(statusRes.body.data.faiss.indexed, true)
  })

  test('chatbot dashboard memakai RAG FAISS dan menyimpan riwayat ke AiInteractionLog', async () => {
    const ownerAgent = request.agent(app)
    await ownerAgent.post('/api/auth/sign-in/email').send({ email: ownerAccount.email, password: ownerAccount.password }).expect(200)

    const chatRes = await ownerAgent
      .post('/api/ai/chat')
      .send({ message: 'Berapa harga isi ulang galon RO?', sessionId: testSessionStaff })
      .expect(200)

    assert.equal(chatRes.body.data.rag.usedRag, true)
    assert.equal(chatRes.body.data.rag.backend, 'faiss')
    assert.match(lastSystemPrompt, /KONTEKS RAG VEKTOR \(FAISS\)/)

    const histRes = await ownerAgent
      .get('/api/ai/history')
      .query({ sessionId: testSessionStaff, limit: 10 })
      .expect(200)

    assert.ok(histRes.body.data.items.length >= 1)
    assert.equal(histRes.body.data.items[0].channel, 'WEB_DASHBOARD')
    assert.equal(histRes.body.data.items[0].intentLabel, 'harga_produk')
    assert.match(histRes.body.data.items[0].engine, /faiss/)
  })

  test('routing keluhan, riwayat publik berbasis sessionId, dan fallback cosine DB', async () => {
    const pubChat = await request(app)
      .post('/api/public/ai/chat')
      .send({ message: 'Galon saya bocor waktu diterima, bagaimana ini?', sessionId: testSessionPublic })
      .expect(200)

    assert.equal(pubChat.body.data.classification.label, 'keluhan')
    assert.match(lastSystemPrompt, /ROUTING INTENT KELUHAN/)

    const pubHist = await request(app)
      .get('/api/public/ai/history')
      .query({ sessionId: testSessionPublic })
      .expect(200)

    assert.equal(pubHist.body.data.items.length, 1)
    assert.equal(pubHist.body.data.items[0].channel, 'WEB_PUBLIC')

    // Uji fallback cosine DB lokal saat FAISS sementara tidak terjangkau
    faissHealthy = false
    const fb = await retrieveRagContext({ query: 'Berapa harga galon isi ulang?', label: 'harga_produk' })
    faissHealthy = true
    assert.equal(fb.usedRag, true)
    assert.equal(fb.backend, 'postgres_cosine_fallback')
  })

  test('proxy /api/ml/overview mengembalikan info model dari layanan ML', async () => {
    const agent = request.agent(app)
    await agent.post('/api/auth/sign-in/email').send({ email: staffAccount.email, password: staffAccount.password }).expect(200)

    const res = await agent.get('/api/ml/overview').expect(200)
    assert.equal(res.body.data.configured, true)
    assert.equal(res.body.data.online, true)
    assert.equal(res.body.data.intent.selected_model, 'tfidf_word12_logreg')
    assert.equal(res.body.data.depot.water_image.selected_model, 'logistic_regression')
  })

  test('owner mengunggah dokumen teks/PDF ke Knowledge Base RAG, di-chunk ke FAISS, dan dihapus bersih', async () => {
    const longParagraph = Array.from(
      { length: 22 },
      (_, idx) => `Bagian ${idx + 1}: Prosedur uji laboratorium dan sanitasi filter RO Tirta Mandiri.`,
    ).join(' ')
    const chunks = splitTextIntoChunks(longParagraph, { chunkSize: 300, overlap: 60 })
    assert.ok(chunks.length >= 3)

    const staffAgent = request.agent(app)
    await staffAgent.post('/api/auth/sign-in/email').send({ email: staffAccount.email, password: staffAccount.password }).expect(200)
    await staffAgent
      .post('/api/ai/rag/documents')
      .send({ title: 'SOP Kasir Dilarang', content: 'Isi dokumen minimal dua puluh karakter.' })
      .expect(403)

    const ownerAgent = request.agent(app)
    await ownerAgent.post('/api/auth/sign-in/email').send({ email: ownerAccount.email, password: ownerAccount.password }).expect(200)

    await ownerAgent
      .post('/api/ai/rag/documents')
      .attach('file', Buffer.from('NOT_A_PDF'), { filename: 'palsu.pdf', contentType: 'application/pdf' })
      .field('title', 'PDF Palsu')
      .expect(422)

    const pdfUpload = await ownerAgent
      .post('/api/ai/rag/documents')
      .attach('file', MINI_TEST_PDF, { filename: 'sop-garansi.pdf', contentType: 'application/pdf' })
      .field('title', 'SOP Garansi PDF')
      .expect(201)

    const pdfDoc = pdfUpload.body.data.document
    createdDocIds.push(pdfDoc.id)
    assert.equal(pdfDoc.mimeType, 'application/pdf')
    assert.ok(pdfDoc.chunkCount >= 1)

    const textUpload = await ownerAgent
      .post('/api/ai/rag/documents')
      .send({ title: 'Panduan Sanitasi RO', content: longParagraph })
      .expect(201)

    const textDoc = textUpload.body.data.document
    createdDocIds.push(textDoc.id)
    assert.ok(textDoc.chunkCount >= 2)

    const listRes = await staffAgent.get('/api/ai/rag/documents').expect(200)
    assert.ok(listRes.body.data.items.some((d) => d.id === pdfDoc.id))

    const retrieval = await retrieveRagContext({
      query: 'Bagaimana SOP garansi jika galon rusak?',
      label: 'keluhan',
    })
    assert.equal(retrieval.usedRag, true)
    assert.ok(retrieval.matches.some((m) => m.sourceType === 'DOCUMENT'))

    await ownerAgent.delete(`/api/ai/rag/documents/${pdfDoc.id}`).expect(200)
    await ownerAgent.delete(`/api/ai/rag/documents/${textDoc.id}`).expect(200)
    const afterList = await staffAgent.get('/api/ai/rag/documents').expect(200)
    assert.ok(!afterList.body.data.items.some((d) => d.id === pdfDoc.id || d.id === textDoc.id))
  })
})
