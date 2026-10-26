import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, test } from 'node:test'

process.env.NODE_ENV = 'test'

const proofDir = fs.mkdtempSync(path.join(os.tmpdir(), 'depot-proofs-'))
process.env.PROOF_STORAGE_DIR = proofDir
process.env.SEED_DEMO_DATA = 'false'
// Origin yang diuji untuk pemeriksaan trustedOrigins Better Auth.
process.env.CLIENT_ORIGIN = 'http://localhost:5173'

const { default: request } = await import('supertest')
const { createApp } = await import('../src/app.js')

const { prisma } = await import('../src/lib/prisma.js')
const { auth } = await import('../src/lib/auth-config.js')
const { jakartaDateKey, dayRangeToUtc } = await import('../src/lib/datetime.js')

const app = createApp()
const runId = randomUUID().slice(0, 8)

const ownerAccount = {
  name: 'Pemilik Uji',
  email: `owner-${runId}@test.local`,
  username: `owner${runId}`,
  password: 'owner12345',
  role: 'OWNER',
}

const staffAccount = {
  name: 'Kasir Uji',
  email: `staff-${runId}@test.local`,
  username: `staff${runId}`,
  password: 'staff12345',
  role: 'STAFF',
}

async function seedAccounts() {
  const { createInternalUser } = await import('../src/lib/auth-config.js')

  await prisma.depotProfile.upsert({
    where: { id: 'depot' },
    update: {},
    create: { id: 'depot', name: 'Depot Air Minum Tirta Mandiri' },
  })

  const owner = await createInternalUser(ownerAccount)
  const staff = await createInternalUser(staffAccount)

  return { owner, staff }
}

async function login(agent, email, password) {
  const response = await agent
    .post('/api/auth/sign-in/email')
    .send({ email, password })
    .expect(200)

  return response.body.user
}

let accounts

before(async () => {
  accounts = await seedAccounts()
})

beforeEach(async () => {
  await prisma.transaction.deleteMany({ where: { cashierId: accounts.staff.id } })
  await prisma.transaction.deleteMany({ where: { cashierId: accounts.owner.id } })
  await prisma.subscription.deleteMany()
  await prisma.product.deleteMany()
  await prisma.product.createMany({
    data: [
      { name: 'Galon 19 Liter', price: 6000 },
      { name: 'Galon 6 Liter', price: 4000 },
      { name: 'Produk Nonaktif', price: 5000, isActive: false },
    ],
  })
})

after(async () => {
  await prisma.transaction.deleteMany({
    where: { cashierId: { in: [accounts.owner.id, accounts.staff.id] } },
  })
  await prisma.session.deleteMany({
    where: { userId: { in: [accounts.owner.id, accounts.staff.id] } },
  })
  await prisma.account.deleteMany({
    where: { userId: { in: [accounts.owner.id, accounts.staff.id] } },
  })
  await prisma.user.deleteMany({
    where: { id: { in: [accounts.owner.id, accounts.staff.id] } },
  })
  await prisma.$disconnect()
  fs.rmSync(proofDir, { recursive: true, force: true })
})

function activeProduct() {
  return prisma.product.findFirst({ where: { isActive: true }, orderBy: { createdAt: 'asc' } })
}

describe('autentikasi', () => {
  test('login pemilik dan pengambilan sesi berhasil', async () => {
    const agent = request.agent(app)
    const user = await login(agent, ownerAccount.email, ownerAccount.password)

    assert.equal(user.role, 'OWNER')

    const session = await agent.get('/api/auth/get-session').expect(200)
    assert.equal(session.body.user.email, ownerAccount.email)
  })

  test('endpoint privat menolak permintaan tanpa sesi', async () => {
    const response = await request(app).get('/api/transactions').expect(401)
    assert.equal(response.body.error.code, 'UNAUTHORIZED')
  })

  test('kasir tidak dapat membuka laporan', async () => {
    const agent = request.agent(app)
    await login(agent, staffAccount.email, staffAccount.password)

    await agent.get('/api/reports/range').expect(403)
  })

  test('akun nonaktif tidak dapat masuk', async () => {
    const agent = request.agent(app)
    await login(agent, staffAccount.email, staffAccount.password)

    await prisma.user.update({ where: { id: accounts.staff.id }, data: { isActive: false } })

    const blocked = await request(app)
      .post('/api/auth/sign-in/email')
      .send({ email: staffAccount.email, password: staffAccount.password })

    assert.ok(blocked.status >= 400)

    await prisma.user.update({ where: { id: accounts.staff.id }, data: { isActive: true } })
  })
})

describe('keamanan origin (trustedOrigins)', () => {
  test('origin frontend terdaftar sebagai origin tepercaya', () => {
    // Regresi: sebelum ini trustedOrigins tidak dikonfigurasi, sehingga Better Auth
    // menolak permintaan ber-Origin http://localhost:5173 dari browser.
    assert.ok(Array.isArray(auth.options.trustedOrigins))
    assert.ok(auth.options.trustedOrigins.length > 0)
    assert.ok(auth.options.trustedOrigins.includes('http://localhost:5173'))
  })

  test('login dari origin frontend yang terdaftar berhasil', async () => {
    const response = await request(app)
      .post('/api/auth/sign-in/email')
      .set('Origin', 'http://localhost:5173')
      .send({ email: ownerAccount.email, password: ownerAccount.password })
      .expect(200)

    assert.equal(response.body.user.email, ownerAccount.email)
  })

  // Catatan: Better Auth tidak menegakkan pemeriksaan origin saat NODE_ENV=test
  // (hanya mencatat log "Invalid origin" tetapi tetap menjawab 200), sehingga
  // penolakan origin asing tidak dapat diuji lewat HTTP di lingkungan uji.
  // Perilaku penolakan diverifikasi manual pada NODE_ENV=development -> HTTP 403.
})

describe('transaksi', () => {
  test('total dihitung di server dan mengabaikan total dari klien', async () => {
    const agent = request.agent(app)
    await login(agent, ownerAccount.email, ownerAccount.password)
    const product = await activeProduct()

    const response = await agent
      .post('/api/transactions')
      .send({
        items: [{ productId: product.id, quantity: 3 }],
        paymentMethod: 'TUNAI',
        totalAmount: 1,
      })
      .expect(201)

    assert.equal(response.body.data.totalAmount, product.price * 3)
    assert.equal(response.body.data.items[0].unitPriceSnapshot, product.price)
    assert.ok(response.body.data.transactionNumber.startsWith('TRX-'))
  })

  test('produk nonaktif ditolak', async () => {
    const agent = request.agent(app)
    await login(agent, ownerAccount.email, ownerAccount.password)
    const inactive = await prisma.product.findFirst({ where: { isActive: false } })

    const response = await agent
      .post('/api/transactions')
      .send({
        items: [{ productId: inactive.id, quantity: 1 }],
        paymentMethod: 'TUNAI',
      })
      .expect(422)

    assert.equal(response.body.error.code, 'UNPROCESSABLE_ENTITY')
  })

  test('harga historis tidak berubah ketika harga produk diperbarui', async () => {
    const agent = request.agent(app)
    await login(agent, ownerAccount.email, ownerAccount.password)
    const product = await activeProduct()

    const created = await agent
      .post('/api/transactions')
      .send({
        items: [{ productId: product.id, quantity: 2 }],
        paymentMethod: 'TUNAI',
      })
      .expect(201)

    await agent
      .patch(`/api/products/${product.id}`)
      .send({ price: product.price + 25000 })
      .expect(200)

    const detail = await agent
      .get(`/api/transactions/${created.body.data.id}`)
      .expect(200)

    assert.equal(detail.body.data.items[0].unitPriceSnapshot, product.price)
    assert.equal(detail.body.data.totalAmount, product.price * 2)
  })

  test('kasir tidak dapat membaca transaksi milik petugas lain', async () => {
    const ownerAgent = request.agent(app)
    await login(ownerAgent, ownerAccount.email, ownerAccount.password)
    const product = await activeProduct()

    const created = await ownerAgent
      .post('/api/transactions')
      .send({
        items: [{ productId: product.id, quantity: 1 }],
        paymentMethod: 'TUNAI',
      })
      .expect(201)

    const staffAgent = request.agent(app)
    await login(staffAgent, staffAccount.email, staffAccount.password)

    await staffAgent.get(`/api/transactions/${created.body.data.id}`).expect(403)
  })

  test('unggah bukti menolak format berkas yang tidak didukung', async () => {
    const agent = request.agent(app)
    await login(agent, ownerAccount.email, ownerAccount.password)
    const product = await activeProduct()

    const created = await agent
      .post('/api/transactions')
      .send({
        items: [{ productId: product.id, quantity: 1 }],
        paymentMethod: 'NON_TUNAI',
      })
      .expect(201)

    const response = await agent
      .post(`/api/transactions/${created.body.data.id}/payment-proof`)
      .attach('proof', Buffer.from('bukan gambar'), 'bukti.txt')
      .expect(422)

    assert.equal(response.body.error.code, 'UNPROCESSABLE_ENTITY')
  })

  test('bukti pembayaran hanya dapat diambil pengguna yang berwenang', async () => {
    const ownerAgent = request.agent(app)
    await login(ownerAgent, ownerAccount.email, ownerAccount.password)
    const product = await activeProduct()

    const created = await ownerAgent
      .post('/api/transactions')
      .send({
        items: [{ productId: product.id, quantity: 1 }],
        paymentMethod: 'NON_TUNAI',
      })
      .expect(201)

    await ownerAgent
      .post(`/api/transactions/${created.body.data.id}/payment-proof`)
      .attach('proof', Buffer.from('bukti transfer'), {
        filename: 'bukti.png',
        contentType: 'image/png',
      })
      .expect(201)

    const staffAgent = request.agent(app)
    await login(staffAgent, staffAccount.email, staffAccount.password)

    await staffAgent.get(`/api/transactions/${created.body.data.id}/proof`).expect(403)

    const allowed = await ownerAgent
      .get(`/api/transactions/${created.body.data.id}/proof`)
      .expect(200)

    assert.equal(allowed.headers['content-type'], 'image/png')
  })

  test('pembatalan mencatat alasan dan dikeluarkan dari laporan', async () => {
    const agent = request.agent(app)
    await login(agent, ownerAccount.email, ownerAccount.password)
    const product = await activeProduct()
    const today = jakartaDateKey()

    const before = await agent.get(`/api/reports/summary?from=${today}&to=${today}`)
    const beforeTotal = before.body.data.totalAmount
    const beforeCancelled = before.body.data.cancelledTransactions

    const created = await agent
      .post('/api/transactions')
      .send({
        items: [{ productId: product.id, quantity: 1 }],
        paymentMethod: 'TUNAI',
      })
      .expect(201)

    const cancelled = await agent
      .post(`/api/transactions/${created.body.data.id}/cancel`)
      .send({ reason: 'Pelanggan membatalkan pesanan' })
      .expect(200)

    assert.equal(cancelled.body.data.status, 'DIBATALKAN')
    assert.equal(cancelled.body.data.cancelReason, 'Pelanggan membatalkan pesanan')
    assert.ok(cancelled.body.data.cancelledBy)

    const afterCancel = await agent.get(`/api/reports/summary?from=${today}&to=${today}`)
    assert.equal(afterCancel.body.data.totalAmount, beforeTotal)
    assert.equal(afterCancel.body.data.cancelledTransactions, beforeCancelled + 1)
  })
})

describe('laporan', () => {
  test('rekap harian sama dengan penjumlahan manual transaksi selesai', async () => {
    const agent = request.agent(app)
    await login(agent, ownerAccount.email, ownerAccount.password)
    const product = await activeProduct()
    const today = jakartaDateKey()

    await agent
      .post('/api/transactions')
      .send({
        items: [
          { productId: product.id, quantity: 2 },
          { productId: product.id, quantity: 1 },
        ],
        paymentMethod: 'NON_TUNAI',
      })
      .expect(201)

    const response = await agent.get(`/api/reports/range?from=${today}&to=${today}`).expect(200)

    const range = dayRangeToUtc(today)
    const expected = await prisma.transaction.findMany({
      where: {
        status: 'SELESAI',
        transactionAt: { gte: range.start, lt: range.end },
      },
      select: { totalAmount: true },
    })
    const expectedTotal = expected.reduce((sum, item) => sum + item.totalAmount, 0)

    assert.equal(response.body.data.totalAmount, expectedTotal)
    assert.equal(response.body.data.completedTransactions, expected.length)
    assert.equal(response.body.data.daily[0].date, today)
    assert.equal(response.body.data.daily[0].totalAmount, expectedTotal)
  })

  test('ekspor laporan menghasilkan berkas Excel (.xlsx) yang valid', async () => {
    const agent = request.agent(app)
    await login(agent, ownerAccount.email, ownerAccount.password)
    const today = jakartaDateKey()

    const parseBinary = (res, callback) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => callback(null, Buffer.concat(chunks)))
    }

    const response = await agent
      .get(`/api/reports/export?from=${today}&to=${today}`)
      .buffer(true)
      .parse(parseBinary)
      .expect(200)

    assert.match(
      response.headers['content-type'],
      /application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet/,
    )
    assert.match(response.headers['content-disposition'], /\.xlsx/)

    // Berkas .xlsx adalah arsip ZIP, diawali bytes "PK".
    assert.ok(Buffer.isBuffer(response.body))
    assert.equal(response.body.subarray(0, 2).toString(), 'PK')
  })
})

describe('informasi depot', () => {
  test('jam operasional tersimpan dan terbaca kembali', async () => {
    const agent = request.agent(app)
    await login(agent, ownerAccount.email, ownerAccount.password)

    const hours = { Senin: '07.00 - 20.00', Selasa: '08.00 - 18.00' }

    const patched = await agent
      .patch('/api/depot-profile')
      .send({ name: 'Depot Air Minum Tirta Mandiri', openingHours: hours })
      .expect(200)

    assert.deepEqual(patched.body.data.openingHours, hours)

    // Regresi: dulu UI mengirim payload tanpa openingHours karena field itu
    // tidak ada di schema validasi frontend, sehingga nilainya tidak tersimpan.
    const fetched = await agent.get('/api/depot-profile').expect(200)
    assert.deepEqual(fetched.body.data.openingHours, hours)

    await agent
      .patch('/api/depot-profile')
      .send({ name: 'Depot Air Minum Tirta Mandiri', openingHours: null })
      .expect(200)
  })
})

