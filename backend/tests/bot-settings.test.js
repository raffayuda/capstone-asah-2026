import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'

process.env.NODE_ENV = 'test'
process.env.SEED_DEMO_DATA = 'false'
process.env.WA_MEDIA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'depot-wa-toggle-'))
process.env.TELEGRAM_MEDIA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'depot-tg-toggle-'))
process.env.FONNTE_TOKEN = 'test_fonnte_toggle_token'
process.env.WA_WEBHOOK_SECRET = 'wa_secret_toggle_123'
process.env.WA_BOT_ENABLED = 'true'
process.env.WA_AUTO_ORDER = 'true'
process.env.WA_REPLY_MODE = 'rules'
process.env.WA_DEVICE = ''
process.env.TELEGRAM_BOT_TOKEN = 'test_tg_toggle_token'
process.env.TELEGRAM_WEBHOOK_SECRET = 'tg_secret_toggle_123'
process.env.TELEGRAM_BOT_ENABLED = 'true'
process.env.TELEGRAM_AUTO_ORDER = 'true'
process.env.TELEGRAM_REPLY_MODE = 'rules'
process.env.AI_SERVICE_URL = ''

const waRequests = []
const tgRequests = []

const mockServer = http.createServer(async (req, res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const raw = Buffer.concat(chunks).toString('utf8')

  if (req.url?.endsWith('/send')) {
    waRequests.push(JSON.parse(raw || '{}'))
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ status: true, id: ['wa-1'] }))
    return
  }

  if (req.url?.startsWith('/bot')) {
    tgRequests.push({ url: req.url, body: raw })
    if (req.url.endsWith('/getMe')) {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          ok: true,
          result: { id: 888, username: 'tirta_toggle_bot', first_name: 'TirtaBot' },
        }),
      )
      return
    }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, result: { message_id: 901 } }))
    return
  }

  res.writeHead(404)
  res.end()
})

await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve))
const mockPort = mockServer.address().port
process.env.FONNTE_API_URL = `http://127.0.0.1:${mockPort}`
process.env.TELEGRAM_API_URL = `http://127.0.0.1:${mockPort}`

const { default: request } = await import('supertest')
const { createApp } = await import('../src/app.js')
const { createInternalUser } = await import('../src/lib/auth-config.js')
const { prisma } = await import('../src/lib/prisma.js')

const app = createApp()
const runId = randomUUID().slice(0, 8)
const testPhone = `62819${runId.slice(0, 6)}11`
const testChatId = `9911${Math.floor(10000 + Math.random() * 89999)}`

let accounts
let originalSetting
let ownerAgent
let staffAgent

async function waitFor(check, { timeout = 8000, interval = 100 } = {}) {
  const started = Date.now()
  for (;;) {
    const result = await check()
    if (result) return result
    if (Date.now() - started > timeout) return null
    await new Promise((resolve) => setTimeout(resolve, interval))
  }
}

before(async () => {
  originalSetting = await prisma.aiSetting.findUnique({ where: { id: 'ai' } })
  if (originalSetting) {
    await prisma.aiSetting.update({
      where: { id: 'ai' },
      data: {
        waBotEnabled: null,
        waReplyMode: null,
        waAutoOrder: null,
        telegramBotEnabled: null,
        telegramReplyMode: null,
        telegramAutoOrder: null,
      },
    })
  }

  const owner = await createInternalUser({
    name: 'Pemilik Toggle Bot',
    email: `owner-bot-${runId}@test.local`,
    username: `ownerbot${runId}`,
    password: 'password123',
    role: 'OWNER',
  })
  const staff = await createInternalUser({
    name: 'Kasir Toggle Bot',
    email: `staff-bot-${runId}@test.local`,
    username: `staffbot${runId}`,
    password: 'password123',
    role: 'STAFF',
  })
  accounts = { owner, staff }

  ownerAgent = request.agent(app)
  await ownerAgent
    .post('/api/auth/sign-in/email')
    .send({ email: owner.email, password: 'password123' })
    .expect(200)

  staffAgent = request.agent(app)
  await staffAgent
    .post('/api/auth/sign-in/email')
    .send({ email: staff.email, password: 'password123' })
    .expect(200)
})

after(async () => {
  await prisma.aiSetting.deleteMany({ where: { id: 'ai' } })
  if (originalSetting) {
    const { id, updatedAt, ...rest } = originalSetting
    await prisma.aiSetting.create({ data: { id: 'ai', ...rest } })
  }

  await prisma.whatsappMessage.deleteMany({ where: { sender: testPhone } })
  await prisma.telegramMessage.deleteMany({ where: { chatId: testChatId } })

  const ids = [accounts.owner.id, accounts.staff.id]
  await prisma.session.deleteMany({ where: { userId: { in: ids } } })
  await prisma.account.deleteMany({ where: { userId: { in: ids } } })
  await prisma.user.deleteMany({ where: { id: { in: ids } } })
  await prisma.$disconnect()
  await new Promise((resolve) => mockServer.close(resolve))
})

describe('Kontrol aktif/nonaktif Bot WhatsApp & Telegram', () => {
  test('endpoint status dan toggle menolak akses tanpa sesi', async () => {
    await request(app).get('/api/whatsapp/status').expect(401)
    await request(app).get('/api/telegram/status').expect(401)
    await request(app).patch('/api/whatsapp/settings').send({ enabled: false }).expect(401)
    await request(app).patch('/api/telegram/settings').send({ enabled: false }).expect(401)
  })

  test('staff dapat melihat status tetapi dilarang mengubah toggle bot (403)', async () => {
    await staffAgent.get('/api/whatsapp/status').expect(200)
    await staffAgent.get('/api/telegram/status').expect(200)
    await staffAgent.patch('/api/whatsapp/settings').send({ enabled: false }).expect(403)
    await staffAgent.patch('/api/telegram/settings').send({ enabled: false }).expect(403)
  })

  test('validasi menolak payload pengaturan kosong', async () => {
    await ownerAgent.patch('/api/whatsapp/settings').send({}).expect(400)
    await ownerAgent.patch('/api/telegram/settings').send({}).expect(400)
  })

  test('owner dapat mematikan dan menyalakan kembali Bot WhatsApp secara dinamis', async () => {
    // 1. Matikan Bot WhatsApp via endpoint settings
    const offRes = await ownerAgent
      .patch('/api/whatsapp/settings')
      .send({ enabled: false, replyMode: 'ai', autoOrder: false })
      .expect(200)

    assert.equal(offRes.body.data.configured, true)
    assert.equal(offRes.body.data.settingEnabled, false)
    assert.equal(offRes.body.data.enabled, false)
    assert.equal(offRes.body.data.botEnabled, false)
    assert.equal(offRes.body.data.replyMode, 'ai')
    assert.equal(offRes.body.data.autoOrder, false)
    assert.equal(offRes.body.data.source, 'database')

    // 2. Pesan WA masuk saat bot mati: harus dicatat ke DB tanpa dibalas otomatis
    waRequests.length = 0
    await request(app)
      .post('/api/whatsapp/webhook?token=wa_secret_toggle_123')
      .send({
        sender: testPhone,
        name: 'Pelanggan Uji WA',
        message: 'Halo admin, apakah buka hari ini?',
        timestamp: 1740000001,
      })
      .expect(200)

    const recordedIn = await waitFor(() =>
      prisma.whatsappMessage.findFirst({
        where: { sender: testPhone, direction: 'IN' },
      }),
    )
    assert.ok(recordedIn, 'Pesan masuk WA harus tetap tercatat di database saat bot mati')

    await new Promise((resolve) => setTimeout(resolve, 250))
    assert.equal(waRequests.length, 0, 'Bot WA yang dimatikan tidak boleh mengirim balasan ke Fonnte')
    const recordedOutOff = await prisma.whatsappMessage.count({
      where: { sender: testPhone, direction: 'OUT' },
    })
    assert.equal(recordedOutOff, 0, 'Tidak boleh ada pesan OUT saat Bot WA dimatikan')

    // 3. Aktifkan kembali Bot WhatsApp dengan mode rules
    const onRes = await ownerAgent
      .patch('/api/whatsapp/settings')
      .send({ enabled: true, replyMode: 'rules', autoOrder: true })
      .expect(200)

    assert.equal(onRes.body.data.enabled, true)
    assert.equal(onRes.body.data.botEnabled, true)

    waRequests.length = 0
    await request(app)
      .post('/api/whatsapp/webhook?token=wa_secret_toggle_123')
      .send({
        sender: testPhone,
        name: 'Pelanggan Uji WA',
        message: 'Info jam buka dan daftar harga dong',
        timestamp: 1740000002,
      })
      .expect(200)

    const recordedOutOn = await waitFor(() =>
      prisma.whatsappMessage.findFirst({
        where: { sender: testPhone, direction: 'OUT' },
      }),
    )
    assert.ok(recordedOutOn, 'Bot WA yang dinyalakan kembali harus membalas pesan masuk')
    assert.ok(waRequests.length >= 1, 'Harus ada panggilan keluar ke mock Fonnte /send')
  })

  test('owner dapat mematikan, menyalakan, dan mereset Bot Telegram ke default server', async () => {
    // 1. Matikan Bot Telegram via endpoint settings
    const offRes = await ownerAgent
      .patch('/api/telegram/settings')
      .send({ enabled: false, replyMode: 'rules', autoOrder: false })
      .expect(200)

    assert.equal(offRes.body.data.configured, true)
    assert.equal(offRes.body.data.settingEnabled, false)
    assert.equal(offRes.body.data.enabled, false)
    assert.equal(offRes.body.data.autoOrder, false)
    assert.equal(offRes.body.data.source, 'database')
    assert.equal(offRes.body.data.bot?.username, 'tirta_toggle_bot')

    // 2. Pesan Telegram masuk saat bot mati: tercatat IN, tidak ada /sendMessage OUT
    tgRequests.length = 0
    await request(app)
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'tg_secret_toggle_123')
      .send({
        update_id: Number(`${testChatId.slice(-4)}01`),
        message: {
          message_id: 1,
          chat: { id: Number(testChatId), type: 'private' },
          from: { id: Number(testChatId), first_name: 'Pelanggan TG', is_bot: false },
          text: 'Halo kak, jam buka?',
        },
      })
      .expect(200)

    const tgIn = await prisma.telegramMessage.findFirst({
      where: { chatId: testChatId, direction: 'IN' },
    })
    assert.ok(tgIn, 'Pesan masuk Telegram harus tetap tercatat saat bot dimatikan')
    assert.equal(
      tgRequests.filter((item) => item.url.endsWith('/sendMessage')).length,
      0,
      'Bot Telegram yang dimatikan tidak boleh mengirim sendMessage',
    )

    // 3. Aktifkan kembali Bot Telegram
    const onRes = await ownerAgent
      .patch('/api/telegram/settings')
      .send({ enabled: true, autoOrder: true })
      .expect(200)

    assert.equal(onRes.body.data.enabled, true)

    tgRequests.length = 0
    await request(app)
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'tg_secret_toggle_123')
      .send({
        update_id: Number(`${testChatId.slice(-4)}02`),
        message: {
          message_id: 2,
          chat: { id: Number(testChatId), type: 'private' },
          from: { id: Number(testChatId), first_name: 'Pelanggan TG', is_bot: false },
          text: 'Harga galon berapa?',
        },
      })
      .expect(200)

    assert.ok(
      tgRequests.some((item) => item.url.endsWith('/sendMessage')),
      'Bot Telegram yang diaktifkan kembali harus mengirim balasan via sendMessage',
    )

    // 4. Reset kembali ke default environment
    const resetRes = await ownerAgent
      .patch('/api/telegram/settings')
      .send({ enabled: null, replyMode: null, autoOrder: null })
      .expect(200)

    assert.equal(resetRes.body.data.source, 'env')
    assert.equal(resetRes.body.data.enabled, true)
  })

  test('Telegram tidak gagal (P2002) saat chatId yang sama memakai nomor HP baru', async () => {
    const suffix = String(Date.now()).slice(-7)
    const switchChatId = `${Date.now()}77`
    const oldPhone = `62811${suffix}1`
    const newPhone = `62822${suffix}2`
    let oldCustomer = null
    let newCustomer = null

    try {
      oldCustomer = await prisma.customer.create({
        data: {
          name: 'Pelanggan Lama TG',
          phone: oldPhone,
          telegramChatId: switchChatId,
        },
      })

      tgRequests.length = 0
      await request(app)
        .post('/api/telegram/webhook')
        .set('x-telegram-bot-api-secret-token', 'tg_secret_toggle_123')
        .send({
          update_id: Number(`${switchChatId.slice(-5)}91`),
          message: {
            message_id: 91,
            chat: { id: Number(switchChatId), type: 'private' },
            from: { id: Number(switchChatId), first_name: 'Pelanggan Baru TG', is_bot: false },
            text: `Halo, saya mau pesan\n1. Uji\n2. 1 galon 19L\n3. Diantar ke Jl. Mawar\n4. Tunai\n5. ${newPhone}`,
          },
        })
        .expect(200)

      const inbound = await prisma.telegramMessage.findFirst({
        where: { chatId: switchChatId, direction: 'IN' },
      })
      assert.ok(inbound, 'Pesan Telegram dengan nomor HP baru harus tersimpan (tidak kena P2002)')

      const updatedOld = await prisma.customer.findUnique({ where: { id: oldCustomer.id } })
      assert.equal(updatedOld.telegramChatId, null, 'telegramChatId lama harus dilepas')

      newCustomer = await prisma.customer.findUnique({ where: { phone: newPhone } })
      assert.ok(newCustomer, 'Customer baru dengan nomor HP baru harus dibuat')
      assert.equal(newCustomer.telegramChatId, switchChatId)

      assert.ok(
        tgRequests.some((item) => item.url.endsWith('/sendMessage')),
        'Bot Telegram harus tetap mengirim balasan saat nomor HP diganti',
      )
    } finally {
      await prisma.telegramMessage.deleteMany({ where: { chatId: switchChatId } })
      if (newCustomer?.id) {
        await prisma.order.deleteMany({ where: { customerId: newCustomer.id } })
        await prisma.customer.deleteMany({ where: { id: newCustomer.id } })
      }
      if (oldCustomer?.id) {
        await prisma.customer.deleteMany({ where: { id: oldCustomer.id } })
      }
    }
  })
})
