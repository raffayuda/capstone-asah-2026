import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { after, before, describe, test } from 'node:test'

process.env.NODE_ENV = 'test'
process.env.SEED_DEMO_DATA = 'false'
process.env.CLIENT_ORIGIN = 'http://localhost:5173'
process.env.OPENROUTER_API_KEY = 'test-batch-vision-key'

const proofDir = fs.mkdtempSync(path.join(os.tmpdir(), 'depot-batch-proofs-'))
process.env.PROOF_STORAGE_DIR = proofDir

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

let nextVisionContent = null

const mockServer = http.createServer(async (req, res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const payload = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')

  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(
    JSON.stringify({
      model: payload.model || 'mock/vision-note',
      choices: [
        {
          message: {
            role: 'assistant',
            content: nextVisionContent || '{}',
          },
        },
      ],
    }),
  )
})

await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve))
const mockPort = mockServer.address().port
process.env.OPENROUTER_BASE_URL = `http://127.0.0.1:${mockPort}`

const { default: request } = await import('supertest')
const { createApp } = await import('../src/app.js')
const { prisma } = await import('../src/lib/prisma.js')
const { parseTransactionNoteLine } = await import('../src/lib/transaction-note-parser.js')

const app = createApp()
const runId = randomUUID().slice(0, 8)
const startedAt = new Date()

const ownerAccount = {
  name: 'Pemilik Batch Uji',
  email: `owner-batch-${runId}@test.local`,
  username: `ownerbatch${runId}`,
  password: 'owner12345',
  role: 'OWNER',
}

let ownerUser
let galon19
let galon6
const createdTransactionIds = []
const createdOrderIds = []
const createdCustomerPhones = []

async function login(agent, email, password) {
  await agent
    .post('/api/auth/sign-in/email')
    .set('Origin', 'http://localhost:5173')
    .send({ email, password })
    .expect(200)
}

before(async () => {
  const { createInternalUser } = await import('../src/lib/auth-config.js')
  await prisma.depotProfile.upsert({
    where: { id: 'depot' },
    update: {},
    create: { id: 'depot', name: 'Depot Air Minum Tirta Mandiri' },
  })

  ownerUser = await createInternalUser(ownerAccount)

  galon19 = await prisma.product.create({
    data: {
      id: `test-19l-${runId}`,
      name: `Galon 19 Liter Batch ${runId}`,
      price: 6000,
      isActive: true,
    },
  })

  galon6 = await prisma.product.create({
    data: {
      id: `test-6l-${runId}`,
      name: `Galon 6 Liter`,
      price: 4000,
      isActive: true,
    },
  })
})

after(async () => {
  if (createdOrderIds.length > 0) {
    await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } }).catch(() => {})
  }
  if (createdTransactionIds.length > 0) {
    await prisma.transaction
      .deleteMany({ where: { id: { in: createdTransactionIds } } })
      .catch(() => {})
  }
  if (createdCustomerPhones.length > 0) {
    await prisma.customer
      .deleteMany({ where: { phone: { in: createdCustomerPhones } } })
      .catch(() => {})
  }
  await prisma.product
    .deleteMany({ where: { id: { in: [galon19.id, galon6.id] } } })
    .catch(() => {})
  await prisma.aiInteractionLog
    .deleteMany({
      where: {
        channel: 'VISION_NOTE',
        createdAt: { gte: startedAt },
      },
    })
    .catch(() => {})
  if (ownerUser?.id) {
    await prisma.auditLog.deleteMany({ where: { actorId: ownerUser.id } }).catch(() => {})
    await prisma.user.delete({ where: { id: ownerUser.id } }).catch(() => {})
  }
  await prisma.$disconnect().catch(() => {})
  await new Promise((resolve) => mockServer.close(resolve))
  fs.rmSync(proofDir, { recursive: true, force: true })
})

describe('Parser catatan cepat & batch Transaksi/Pesanan', () => {
  test('parseTransactionNoteLine mengurai "Pak rohman beli galon 6 liter" tanpa tertukar ukuran vs qty', () => {
    const catalog = [
      { id: galon19.id, name: 'Galon 19 Liter', price: 6000, isActive: true },
      { id: galon6.id, name: 'Galon 6 Liter', price: 4000, isActive: true },
    ]

    const simple = parseTransactionNoteLine('Pak rohman beli galon 6 liter', catalog)
    assert.equal(simple.customerName, 'Pak Rohman')
    assert.equal(simple.items.length, 1)
    assert.equal(simple.items[0].productId, galon6.id)
    assert.equal(simple.items[0].quantity, 1)
    assert.equal(simple.isSettled, true)

    const rich = parseTransactionNoteLine(
      'Pak Budi beli 2 galon 19L antar Jl. Melati No 5 non tunai belum lunas 081234567890',
      catalog,
    )
    assert.equal(rich.customerName, 'Pak Budi')
    assert.equal(rich.items[0].productId, galon19.id)
    assert.equal(rich.items[0].quantity, 2)
    assert.equal(rich.fulfillmentType, 'DELIVERY')
    assert.match(rich.address || '', /Jl\. Melati No 5/i)
    assert.equal(rich.paymentMethod, 'NON_TUNAI')
    assert.equal(rich.isSettled, false)
    assert.equal(rich.customerPhone, '6281234567890')
  })

  test('POST /api/transactions/parse-notes membaca foto catatan via Vision AI dan teks multi-baris', async () => {
    const agent = request.agent(app)
    await login(agent, ownerAccount.email, ownerAccount.password)

    nextVisionContent = JSON.stringify({
      isReadableNote: true,
      rawTranscript: '1. Pak Rohman beli galon 6 liter\n2. Bu Ani 2 galon 19L antar Jl Mawar 9 belum lunas',
      entries: [
        {
          customerName: 'Pak Rohman',
          items: [{ productId: galon6.id, productName: 'Galon 6 Liter', quantity: 1 }],
          fulfillmentType: 'PICKUP',
          paymentMethod: 'TUNAI',
          isSettled: true,
          rawLine: 'Pak Rohman beli galon 6 liter',
        },
        {
          customerName: 'Bu Ani',
          items: [{ productId: galon19.id, productName: galon19.name, quantity: 2 }],
          fulfillmentType: 'DELIVERY',
          address: 'Jl. Mawar 9',
          paymentMethod: 'NON_TUNAI',
          isSettled: false,
          rawLine: 'Bu Ani 2 galon 19L antar Jl Mawar 9 non tunai belum lunas',
        },
      ],
    })

    const photoRes = await agent
      .post('/api/transactions/parse-notes')
      .attach('photo', ONE_PIXEL_PNG, { filename: 'catatan.png', contentType: 'image/png' })
      .expect(200)

    nextVisionContent = null

    assert.equal(photoRes.body.data.source, 'VISION_PHOTO')
    assert.equal(photoRes.body.data.entries.length, 2)
    assert.equal(photoRes.body.data.entries[0].customerName, 'Pak Rohman')
    assert.equal(photoRes.body.data.entries[0].items[0].quantity, 1)
    assert.equal(photoRes.body.data.entries[0].isSettled, true)
    assert.equal(photoRes.body.data.entries[1].customerName, 'Bu Ani')
    assert.equal(photoRes.body.data.entries[1].isSettled, false)

    const textRes = await agent
      .post('/api/transactions/parse-notes')
      .send({ text: 'Pak rohman beli galon 6 liter' })
      .expect(200)

    assert.equal(textRes.body.data.source, 'TEXT')
    assert.equal(textRes.body.data.entries.length, 1)
    assert.equal(textRes.body.data.entries[0].customerName, 'Pak Rohman')
    assert.match(textRes.body.data.entries[0].items[0].productName, /6\s*liter/i)
    assert.equal(textRes.body.data.entries[0].items[0].quantity, 1)
  })

  test('POST /api/transactions/batch memisahkan lunas -> Transaksi dan belum lunas -> Pesanan, serta menyembunyikan Pesanan selesai+lunas', async () => {
    const agent = request.agent(app)
    await login(agent, ownerAccount.email, ownerAccount.password)

    const phoneSettled = `628551122${runId.replace(/[^0-9]/g, '').padEnd(4, '9').slice(0, 4)}`
    createdCustomerPhones.push(phoneSettled)

    const batchRes = await agent
      .post('/api/transactions/batch')
      .send({
        entries: [
          {
            customerName: `Pak Rohman ${runId}`,
            customerPhone: phoneSettled,
            fulfillmentType: 'PICKUP',
            paymentMethod: 'TUNAI',
            isSettled: true,
            items: [{ productId: galon6.id, quantity: 1 }],
            notes: 'Catatan buku lunas',
          },
          {
            customerName: `Ibu Belum Lunas ${runId}`,
            fulfillmentType: 'DELIVERY',
            address: 'Jl. Melati No. 5',
            includeDeliveryFee: true,
            paymentMethod: 'NON_TUNAI',
            isSettled: false,
            items: [{ productId: galon19.id, quantity: 2 }],
            notes: 'Catatan belum lunas',
          },
        ],
      })
      .expect(201)

    assert.equal(batchRes.body.data.summary.totalCount, 2)
    assert.equal(batchRes.body.data.summary.transactionCount, 1)
    assert.equal(batchRes.body.data.summary.orderCount, 1)

    const settledTx = batchRes.body.data.transactions[0]
    const unsettledOrder = batchRes.body.data.orders[0]
    createdTransactionIds.push(settledTx.id)
    createdOrderIds.push(unsettledOrder.id)

    assert.equal(settledTx.customerName, `Pak Rohman ${runId}`)
    assert.equal(settledTx.totalAmount, 4000)

    // Unggah bukti opsional pada transaksi TUNAI dan pesanan
    await agent
      .post(`/api/transactions/${settledTx.id}/payment-proof`)
      .attach('proof', ONE_PIXEL_PNG, { filename: 'nota-tunai.png', contentType: 'image/png' })
      .expect(201)

    await agent
      .post(`/api/orders/${unsettledOrder.id}/proof`)
      .attach('proof', ONE_PIXEL_PNG, { filename: 'tf-order.png', contentType: 'image/png' })
      .expect(201)

    // Entri lunas & selesai hanya ada di Transaksi, bukan di Pesanan
    const txSearchRes = await agent
      .get('/api/transactions')
      .query({ search: `Pak Rohman ${runId}` })
      .expect(200)
    assert.ok(
      txSearchRes.body.data.items.some((t) => t.id === settledTx.id && t.proof?.id),
      'Transaksi lunas dan bukti opsionalnya harus tampil di daftar Transaksi',
    )

    const orderSearchSettled = await agent
      .get('/api/orders')
      .query({ search: `Pak Rohman ${runId}` })
      .expect(200)
    assert.equal(orderSearchSettled.body.data.items.length, 0)

    // Entri belum lunas tampil di Pesanan aktif
    const orderActiveRes = await agent
      .get('/api/orders')
      .query({ search: unsettledOrder.orderNumber })
      .expect(200)
    assert.equal(orderActiveRes.body.data.items.length, 1)

    // Selesaikan & lunaskan pesanan -> berpindah ke Transaksi dan hilang dari Pesanan aktif
    const completeRes = await agent
      .post(`/api/orders/${unsettledOrder.id}/complete`)
      .send({ markPaid: true })
      .expect(201)

    const convertedTx = completeRes.body.data.transaction
    createdTransactionIds.push(convertedTx.id)
    assert.equal(convertedTx.customerName, `Ibu Belum Lunas ${runId}`)

    const orderAfterComplete = await agent
      .get('/api/orders')
      .query({ search: unsettledOrder.orderNumber })
      .expect(200)
    assert.equal(
      orderAfterComplete.body.data.items.length,
      0,
      'Pesanan yang sudah LUNAS dan SELESAI tidak boleh tampil lagi di daftar Pesanan default',
    )

    const convertedTxSearch = await agent
      .get('/api/transactions')
      .query({ search: convertedTx.transactionNumber })
      .expect(200)
    assert.ok(convertedTxSearch.body.data.items.some((t) => t.id === convertedTx.id))
  })
})
