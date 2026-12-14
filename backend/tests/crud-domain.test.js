import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { after, before, describe, test } from 'node:test'

process.env.NODE_ENV = 'test'
process.env.SEED_DEMO_DATA = 'false'
process.env.CLIENT_ORIGIN = 'http://localhost:5173'

const proofDir = fs.mkdtempSync(path.join(os.tmpdir(), 'depot-crud-domain-'))
process.env.PROOF_STORAGE_DIR = proofDir

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

const { default: request } = await import('supertest')
const { env } = await import('../src/config/env.js')
const { createApp } = await import('../src/app.js')
const { prisma } = await import('../src/lib/prisma.js')
const {
  PRODUCTION_PRIMARY_ORIGIN,
  getAuthBaseUrl,
  getOpenRouterAppUrl,
  getPrimaryWebOrigin,
  getTrustedOrigins,
  isAllowedCorsOrigin,
  normalizeOrigin,
} = await import('../src/lib/origin.js')

const app = createApp()
const runId = randomUUID().slice(0, 8)
const startedAt = new Date()

const ownerAccount = {
  name: 'Pemilik CRUD Uji',
  email: `owner-crud-${runId}@test.local`,
  username: `ownercrud${runId}`,
  password: 'owner12345',
  role: 'OWNER',
}

const staffAccount = {
  name: 'Kasir CRUD Uji',
  email: `staff-crud-${runId}@test.local`,
  username: `staffcrud${runId}`,
  password: 'staff12345',
  role: 'STAFF',
}

let ownerUser
let staffUser
let galon6
let galon19
const createdTxIds = []
const createdOrderIds = []
const createdPhones = []

async function login(agent, email, password) {
  await agent
    .post('/api/auth/sign-in/email')
    .set('Origin', 'http://localhost:5173')
    .send({ email, password })
    .expect(200)
}

before(async () => {
  const { createInternalUser } = await import('../src/lib/auth-config.js')
  ownerUser = await createInternalUser(ownerAccount)
  staffUser = await createInternalUser(staffAccount)

  galon6 = await prisma.product.create({
    data: {
      id: `crud-6l-${runId}`,
      name: `Galon 6L CRUD ${runId}`,
      price: 4000,
      isActive: true,
    },
  })

  galon19 = await prisma.product.create({
    data: {
      id: `crud-19l-${runId}`,
      name: `Galon 19L CRUD ${runId}`,
      price: 6000,
      isActive: true,
    },
  })
})

after(async () => {
  if (createdOrderIds.length > 0) {
    await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } }).catch(() => {})
  }
  if (createdTxIds.length > 0) {
    await prisma.transaction
      .deleteMany({ where: { id: { in: createdTxIds } } })
      .catch(() => {})
  }
  if (createdPhones.length > 0) {
    await prisma.customer.deleteMany({ where: { phone: { in: createdPhones } } }).catch(() => {})
  }
  await prisma.product
    .deleteMany({ where: { id: { in: [galon6?.id, galon19?.id].filter(Boolean) } } })
    .catch(() => {})
  await prisma.auditLog.deleteMany({
    where: {
      actorId: { in: [ownerUser?.id, staffUser?.id].filter(Boolean) },
      createdAt: { gte: startedAt },
    },
  })
  await prisma.user.deleteMany({
    where: { id: { in: [ownerUser?.id, staffUser?.id].filter(Boolean) } },
  })
  await prisma.$disconnect()
  fs.rmSync(proofDir, { recursive: true, force: true })
})

describe('helper origin & migrasi domain produksi', () => {
  test('normalizeOrigin menghapus trailing slash dan spasi', () => {
    assert.equal(normalizeOrigin(' https://tirta-mandiri.boday.web.id/ '), PRODUCTION_PRIMARY_ORIGIN)
    assert.equal(normalizeOrigin('https://capstone-asah-2026.vercel.app///'), 'https://capstone-asah-2026.vercel.app')
  })

  test('di produksi domain kustom selalu dipercaya walau CLIENT_ORIGIN masih domain lama', () => {
    const prevNodeEnv = env.NODE_ENV
    const prevOrigin = env.CLIENT_ORIGIN
    const prevAuthUrl = env.BETTER_AUTH_URL
    const prevOpenRouter = env.OPENROUTER_APP_URL

    try {
      env.NODE_ENV = 'production'
      env.CLIENT_ORIGIN = 'https://capstone-asah-2026.vercel.app/'
      env.BETTER_AUTH_URL = 'https://capstone-asah-2026.vercel.app'
      env.OPENROUTER_APP_URL = 'https://capstone-asah-2026.vercel.app'

      const trusted = getTrustedOrigins()
      assert.ok(trusted.includes(PRODUCTION_PRIMARY_ORIGIN))
      assert.ok(trusted.includes('https://capstone-asah-2026.vercel.app'))
      assert.equal(isAllowedCorsOrigin('https://tirta-mandiri.boday.web.id/'), true)
      assert.equal(isAllowedCorsOrigin('https://evil.example.com'), false)
      assert.equal(getPrimaryWebOrigin(), PRODUCTION_PRIMARY_ORIGIN)
      assert.equal(getAuthBaseUrl(), PRODUCTION_PRIMARY_ORIGIN)
      assert.equal(getOpenRouterAppUrl(), PRODUCTION_PRIMARY_ORIGIN)
    } finally {
      env.NODE_ENV = prevNodeEnv
      env.CLIENT_ORIGIN = prevOrigin
      env.BETTER_AUTH_URL = prevAuthUrl
      env.OPENROUTER_APP_URL = prevOpenRouter
    }
  })
})

describe('CRUD detail, edit, dan hapus Transaksi', () => {
  test('pemilik dapat edit item/ongkir/pembayaran dan hapus transaksi beserta bukti bayar', async () => {
    const ownerAgent = request.agent(app)
    const staffAgent = request.agent(app)
    await login(ownerAgent, ownerAccount.email, ownerAccount.password)
    await login(staffAgent, staffAccount.email, staffAccount.password)

    const phone = `0813${Math.floor(10000000 + Math.random() * 89999999)}`
    createdPhones.push(`62${phone.slice(1)}`)

    const createRes = await ownerAgent
      .post('/api/transactions')
      .send({
        items: [{ productId: galon6.id, quantity: 1 }],
        paymentMethod: 'TUNAI',
        fulfillmentType: 'PICKUP',
        customerName: `Pelanggan Awal ${runId}`,
        notes: 'Awal tunai',
        isSettled: true,
      })
      .expect(201)

    const txId = createRes.body.data.id
    createdTxIds.push(txId)
    assert.equal(createRes.body.data.totalAmount, 4000)

    // Kasir lain tidak boleh edit/hapus transaksi milik owner
    await staffAgent
      .patch(`/api/transactions/${txId}`)
      .send({ notes: 'Percobaan ubah oleh kasir lain' })
      .expect(403)
    await staffAgent.delete(`/api/transactions/${txId}`).expect(403)

    // Owner edit transaksi: ubah produk, jadi DELIVERY + ongkir, NON_TUNAI, isi no HP
    const editRes = await ownerAgent
      .patch(`/api/transactions/${txId}`)
      .send({
        items: [{ productId: galon19.id, quantity: 2 }],
        paymentMethod: 'NON_TUNAI',
        fulfillmentType: 'DELIVERY',
        address: 'Jl. Merdeka No. 99',
        includeDeliveryFee: true,
        customerName: `Pelanggan Edit ${runId}`,
        customerPhone: phone,
        notes: 'Sudah diedit jadi antar',
      })
      .expect(200)

    assert.equal(editRes.body.data.customerName, `Pelanggan Edit ${runId}`)
    assert.equal(editRes.body.data.paymentMethod, 'NON_TUNAI')
    assert.equal(editRes.body.data.fulfillmentType, 'DELIVERY')
    assert.equal(
      editRes.body.data.totalAmount,
      6000 * 2 + env.ORDER_DELIVERY_FEE,
      'Total transaksi edit harus dihitung ulang oleh server termasuk ongkos kirim',
    )

    // Unggah bukti lalu hapus transaksi -> bukti ikut terhapus bersih
    await ownerAgent
      .post(`/api/transactions/${txId}/payment-proof`)
      .attach('proof', ONE_PIXEL_PNG, { filename: 'bukti-hapus.png', contentType: 'image/png' })
      .expect(201)

    const delRes = await ownerAgent.delete(`/api/transactions/${txId}`).expect(200)
    assert.equal(delRes.body.data.deleted, true)

    await ownerAgent.get(`/api/transactions/${txId}`).expect(404)
  })
})

describe('CRUD detail, edit, dan hapus Pesanan', () => {
  test('petugas dapat edit layanan/pelanggan/ongkir pesanan aktif dan hapus pesanan', async () => {
    const staffAgent = request.agent(app)
    await login(staffAgent, staffAccount.email, staffAccount.password)

    const phone = `0812${Math.floor(10000000 + Math.random() * 89999999)}`
    createdPhones.push(`62${phone.slice(1)}`)

    const createRes = await staffAgent
      .post('/api/transactions')
      .send({
        items: [{ productId: galon6.id, quantity: 1 }],
        paymentMethod: 'TUNAI',
        fulfillmentType: 'PICKUP',
        customerName: `Order Awal ${runId}`,
        customerPhone: phone,
        isSettled: false,
      })
      .expect(201)

    const orderId = createRes.body.data.id
    createdOrderIds.push(orderId)
    assert.equal(createRes.body.data.totalAmount, 4000)

    const editRes = await staffAgent
      .patch(`/api/orders/${orderId}`)
      .send({
        customerName: `Order Edit ${runId}`,
        fulfillmentType: 'DELIVERY',
        address: 'Jl. Diponegoro 12',
        includeDeliveryFee: true,
        paymentMethod: 'NON_TUNAI',
        items: [{ productId: galon19.id, quantity: 3 }],
        notes: 'Minta antar sore',
      })
      .expect(200)

    assert.equal(editRes.body.data.customerName, `Order Edit ${runId}`)
    assert.equal(editRes.body.data.subtotal, 18000)
    assert.equal(editRes.body.data.deliveryFee, env.ORDER_DELIVERY_FEE)
    assert.equal(editRes.body.data.totalAmount, 18000 + env.ORDER_DELIVERY_FEE)
    assert.ok(
      editRes.body.data.events.some((ev) => ev.status === 'PESANAN_DIUBAH'),
      'Event perubahan pesanan harus tercatat di timeline',
    )

    await staffAgent
      .post(`/api/orders/${orderId}/proof`)
      .attach('proof', ONE_PIXEL_PNG, { filename: 'bukti-order.png', contentType: 'image/png' })
      .expect(201)

    const deleteRes = await staffAgent.delete(`/api/orders/${orderId}`).expect(200)
    assert.equal(deleteRes.body.data.deleted, true)

    await staffAgent.get(`/api/orders/${orderId}`).expect(404)
  })
})
