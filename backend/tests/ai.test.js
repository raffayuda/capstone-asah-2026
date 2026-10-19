import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, describe, test } from 'node:test'

process.env.NODE_ENV = 'test'
process.env.SEED_DEMO_DATA = 'false'
// Uji ini berjalan tanpa kunci API supaya jalur "belum dikonfigurasi"
// deterministik dan tidak memanggil jaringan.
process.env.OPENROUTER_API_KEY = ''
process.env.AI_SERVICE_URL = ''

const { default: request } = await import('supertest')
const { createApp } = await import('../src/app.js')
const { prisma } = await import('../src/lib/prisma.js')

const app = createApp()
const runId = randomUUID().slice(0, 8)

const ownerAccount = {
  name: 'Pemilik AI Uji',
  email: `owner-ai-${runId}@test.local`,
  username: `ownerai${runId}`,
  password: 'owner12345',
  role: 'OWNER',
}

const staffAccount = {
  name: 'Kasir AI Uji',
  email: `staff-ai-${runId}@test.local`,
  username: `staffai${runId}`,
  password: 'staff12345',
  role: 'STAFF',
}

let accounts
let originalSetting

async function login(agent, email, password) {
  await agent.post('/api/auth/sign-in/email').send({ email, password }).expect(200)
}

before(async () => {
  originalSetting = await prisma.aiSetting.findUnique({ where: { id: 'ai' } })

  const { createInternalUser } = await import('../src/lib/auth-config.js')
  const owner = await createInternalUser(ownerAccount)
  const staff = await createInternalUser(staffAccount)
  accounts = { owner, staff }
})

after(async () => {
  // Kembalikan pengaturan AI ke kondisi semula agar tidak mengubah data pengguna.
  await prisma.aiSetting.deleteMany({ where: { id: 'ai' } })
  if (originalSetting) {
    const { id, updatedAt, ...rest } = originalSetting
    await prisma.aiSetting.create({ data: { id: 'ai', ...rest } })
  }

  const ids = [accounts.owner.id, accounts.staff.id]
  await prisma.session.deleteMany({ where: { userId: { in: ids } } })
  await prisma.account.deleteMany({ where: { userId: { in: ids } } })
  await prisma.user.deleteMany({ where: { id: { in: ids } } })
  await prisma.$disconnect()
})

describe('status AI', () => {
  test('endpoint AI privat menolak permintaan tanpa sesi', async () => {
    await request(app).get('/api/ai/status').expect(401)
    await request(app).post('/api/ai/chat').send({ message: 'halo' }).expect(401)
  })

  test('status publik melaporkan AI belum dikonfigurasi pada lingkungan uji', async () => {
    const response = await request(app).get('/api/public/ai/status').expect(200)
    assert.equal(response.body.data.enabled, false)
    assert.equal(response.body.data.classifierConfigured, false)
  })
})

describe('pengaturan model AI', () => {
  test('kasir tidak boleh membuka pengaturan model', async () => {
    const agent = request.agent(app)
    await login(agent, staffAccount.email, staffAccount.password)

    await agent.get('/api/ai/settings').expect(403)
    await agent.get('/api/ai/models').expect(403)
  })

  test('owner dapat membaca pengaturan efektif', async () => {
    const agent = request.agent(app)
    await login(agent, ownerAccount.email, ownerAccount.password)

    const response = await agent.get('/api/ai/settings').expect(200)
    assert.ok(response.body.data.effective.model)
    assert.equal(typeof response.body.data.effective.temperature, 'number')
    assert.equal(response.body.data.apiKeyConfigured, false)
  })

  test('owner dapat mengganti model lalu mengembalikannya ke default env', async () => {
    const agent = request.agent(app)
    await login(agent, ownerAccount.email, ownerAccount.password)

    const updated = await agent
      .patch('/api/ai/settings')
      .send({ model: 'openai/gpt-4o-mini', temperature: 0.2 })
      .expect(200)

    assert.equal(updated.body.data.effective.model, 'openai/gpt-4o-mini')
    assert.equal(updated.body.data.source.model, 'database')

    // Nilai null mengembalikan ke default dari environment.
    const reset = await agent
      .patch('/api/ai/settings')
      .send({ model: null, temperature: null })
      .expect(200)

    assert.equal(reset.body.data.source.model, 'env')
  })

  test('model kosong ditolak', async () => {
    const agent = request.agent(app)
    await login(agent, ownerAccount.email, ownerAccount.password)

    const response = await agent.patch('/api/ai/settings').send({ model: '' }).expect(400)
    assert.equal(response.body.error.code, 'BAD_REQUEST')
  })
})

describe('chatbot', () => {
  test('pesan kosong ditolak sebelum memanggil model', async () => {
    const agent = request.agent(app)
    await login(agent, ownerAccount.email, ownerAccount.password)

    const response = await agent.post('/api/ai/chat').send({ message: '   ' }).expect(400)
    assert.equal(response.body.error.code, 'BAD_REQUEST')
  })

  test('chat mengembalikan 503 saat kunci OpenRouter belum diisi', async () => {
    const agent = request.agent(app)
    await login(agent, ownerAccount.email, ownerAccount.password)

    const response = await agent
      .post('/api/ai/chat')
      .send({ message: 'Berapa harga galon isi ulang?' })
      .expect(503)

    assert.equal(response.body.error.code, 'AI_NOT_CONFIGURED')
  })

  test('chat publik juga gagal dengan rapi saat belum dikonfigurasi', async () => {
    const response = await request(app)
      .post('/api/public/ai/chat')
      .send({ message: 'Depot buka sampai jam berapa?' })
      .expect(503)

    assert.equal(response.body.error.code, 'AI_NOT_CONFIGURED')
  })
})
