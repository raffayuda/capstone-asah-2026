import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, test } from 'node:test'

process.env.NODE_ENV = 'test'
process.env.SEED_DEMO_DATA = 'false'
process.env.PROOF_STORAGE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'depot-proofs-wa-'))

const waMediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'depot-wa-media-'))
process.env.WA_MEDIA_DIR = waMediaDir
process.env.WA_WEBHOOK_SECRET = 'rahasia-uji-123'
process.env.WA_BOT_ENABLED = 'true'
process.env.WA_AUTO_ORDER = 'true'
process.env.WA_USE_INBOXID = 'true'
process.env.WA_REPLY_MODE = 'rules'
// Dikosongkan agar pengujian tidak bergantung pada WA_DEVICE di .env pengembang.
process.env.WA_DEVICE = ''
process.env.OPENROUTER_API_KEY = 'test-key'
process.env.OPENROUTER_MODEL = 'mock/model'

// Merekam body request ke Fonnte /send untuk memverifikasi bentuk payload.
const sentBodies = []
// Menghitung panggilan ke model generatif: mode aturan tidak boleh memanggilnya.
let chatCompletionCalls = 0

// Layanan tiruan untuk klasifikasi, OpenRouter, dan Fonnte. Tidak ada
// panggilan jaringan keluar pada pengujian ini.
const mockServer = http.createServer((req, res) => {
  let raw = ''
  req.on('data', (chunk) => {
    raw += chunk
  })
  req.on('end', () => {
    const url = req.url || ''
    const send = (status, payload) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(payload))
    }

    if (url.endsWith('/classify')) {
      send(200, {
        text: 'mock',
        label: 'pemesanan',
        confidence: 0.95,
        needs_clarification: false,
        next_action: 'continue_to_gemini',
        model_version: 'test',
      })
      return
    }

    if (url.endsWith('/send')) {
      sentBodies.push(JSON.parse(raw || '{}'))
      send(200, { status: true, detail: 'success! message in queue', id: ['1'] })
      return
    }

    if (url.endsWith('/chat/completions')) {
      chatCompletionCalls += 1
      send(200, {
        model: 'mock/model',
        choices: [
          {
            message: { role: 'assistant', content: 'Baik, pesanan Anda kami catat.' },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      })
      return
    }

    send(404, { error: { message: 'not found' } })
  })
})

await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve))
const mockPort = mockServer.address().port
const mockBase = `http://127.0.0.1:${mockPort}`

process.env.AI_SERVICE_URL = mockBase
process.env.FONNTE_API_URL = mockBase
process.env.OPENROUTER_BASE_URL = mockBase

const { default: request } = await import('supertest')
const { createApp } = await import('../src/app.js')
const { prisma } = await import('../src/lib/prisma.js')
const { parseOrderDraft } = await import('../src/lib/whatsapp/order-parser.js')
const { detectIntentByRules, resolveIntent } = await import('../src/lib/whatsapp/intent.js')
const { buildRuleBasedReply } = await import('../src/lib/whatsapp/reply.js')

const app = createApp()
const runId = randomUUID().slice(0, 8)
const webhookUrl = '/api/whatsapp/webhook'

const ownerAccount = {
  name: 'Pemilik WA Uji',
  email: `owner-wa-${runId}@test.local`,
  username: `ownerwa${runId}`,
  password: 'owner12345',
  role: 'OWNER',
}

let accounts
let product
let originalSetting
const testPhones = []

async function login(agent, email, password) {
  await agent.post('/api/auth/sign-in/email').send({ email, password }).expect(200)
}

function agentFor() {
  return request.agent(app)
}

async function waitFor(check, { timeout = 8000, interval = 100 } = {}) {
  const started = Date.now()
  for (;;) {
    const result = await check()
    if (result) return result
    if (Date.now() - started > timeout) return null
    await new Promise((resolve) => setTimeout(resolve, interval))
  }
}

function phone(tag) {
  const value = `62811${runId.slice(0, 4)}${tag}`
  testPhones.push(value)
  return value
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
  const { createInternalUser } = await import('../src/lib/auth-config.js')
  accounts = { owner: await createInternalUser(ownerAccount) }
})

beforeEach(async () => {
  await prisma.orderItem.deleteMany({ where: { order: { customerPhone: { in: testPhones } } } })
  await prisma.whatsappMessage.deleteMany({ where: { sender: { in: testPhones } } })
  await prisma.order.deleteMany({ where: { customerPhone: { in: testPhones } } })
  await prisma.customer.deleteMany({ where: { phone: { in: testPhones } } })

  product = await prisma.product.upsert({
    where: { id: `wa-product-${runId}` },
    update: { name: `Galon Uji ${runId}`, price: 6000, isActive: true },
    create: {
      id: `wa-product-${runId}`,
      name: `Galon Uji ${runId}`,
      price: 6000,
      isActive: true,
    },
  })
})

after(async () => {
  await prisma.orderItem.deleteMany({ where: { order: { customerPhone: { in: testPhones } } } })
  await prisma.whatsappMessage.deleteMany({ where: { sender: { in: testPhones } } })
  await prisma.order.deleteMany({ where: { customerPhone: { in: testPhones } } })
  await prisma.customer.deleteMany({ where: { phone: { in: testPhones } } })
  await prisma.transactionItem.deleteMany({
    where: { transaction: { cashierId: accounts.owner.id } },
  })
  await prisma.transaction.deleteMany({ where: { cashierId: accounts.owner.id } })
  await prisma.product.deleteMany({ where: { id: `wa-product-${runId}` } })
  await prisma.session.deleteMany({ where: { userId: accounts.owner.id } })
  await prisma.account.deleteMany({ where: { userId: accounts.owner.id } })
  await prisma.user.deleteMany({ where: { id: accounts.owner.id } })
  await prisma.aiSetting.deleteMany({ where: { id: 'ai' } })
  if (originalSetting) {
    const { id, updatedAt, ...rest } = originalSetting
    await prisma.aiSetting.create({ data: { id: 'ai', ...rest } })
  }
  await prisma.$disconnect()
  mockServer.close()
})

describe('penguraian pesan menjadi draf', () => {
  test('mengambil kuantitas, alamat, dan metode pembayaran', () => {
    const draft = parseOrderDraft({
      message: 'mau pesan 2 galon 19 liter, transfer ya. antar ke Jalan Melati 5',
      products: [{ id: 'p1', name: 'Galon 19 Liter', price: 6000 }],
    })

    assert.equal(draft.items.length, 1)
    assert.equal(draft.items[0].quantity, 2)
    assert.equal(draft.paymentMethod, 'NON_TUNAI')
    assert.match(draft.address, /Jalan Melati 5/)
  })

  test('tidak mengarang item bila produk tidak disebut', () => {
    const draft = parseOrderDraft({
      message: 'saya mau pesan air minum dong',
      products: [{ id: 'p1', name: 'Galon 19 Liter', price: 6000 }],
    })

    assert.equal(draft.items.length, 0)
    assert.equal(draft.paymentMethod, null)
  })

  test('tidak salah membaca ukuran liter sebagai kuantitas', () => {
    const draft = parseOrderDraft({
      message: 'mau pesan galon 19 liter',
      products: [{ id: 'p1', name: 'Galon 19 Liter', price: 6000 }],
    })

    assert.equal(draft.items[0].quantity, 1)
  })

  test('menangani format bernomor dan produk duplikat serta alamat di dalam kurung', () => {
    const draft = parseOrderDraft({
      message: '1. Raffa\n2. 19L\n3. diantar ( Jalan Sudirman )\n4. non-tunai (qris)',
      products: [
        { id: 'test-galon-19', name: 'Galon 19 Liter', price: 6000 },
        { id: 'real-galon-19', name: 'Galon 19 Liter', price: 6000 },
        { id: 'real-galon-6', name: 'Galon 6 Liter', price: 4000 },
      ],
    })

    assert.equal(draft.customerName, 'Raffa')
    assert.equal(draft.items.length, 1)
    assert.equal(draft.items[0].productId, 'real-galon-19')
    assert.equal(draft.items[0].quantity, 1)
    assert.equal(draft.fulfillmentType, 'DELIVERY')
    assert.equal(draft.address, 'Jalan Sudirman')
    assert.equal(draft.paymentMethod, 'NON_TUNAI')
  })

  test('mengekstrak nomor HP/WA dari pesan bernomor maupun label teks tanpa salah baca angka jalan/ukuran', () => {
    const draft = parseOrderDraft({
      message: '1. Budi\n2. 2 galon 19L\n3. Jl. Merpati No. 19\n4. Tunai\n5. 0812-3456-7890',
      products: [{ id: 'real-galon-19', name: 'Galon 19 Liter', price: 6000 }],
    })

    assert.equal(draft.customerName, 'Budi')
    assert.equal(draft.customerPhone, '6281234567890')
    assert.equal(draft.items[0].quantity, 2)
    assert.match(draft.address, /Jl\. Merpati No\. 19/)

    const noPhoneDraft = parseOrderDraft({
      message: 'pesan 2 galon 19L antar ke Jl. Anggrek No. 12',
      products: [{ id: 'real-galon-19', name: 'Galon 19 Liter', price: 6000 }],
    })
    assert.equal(noPhoneDraft.customerPhone, null)
  })

  test('balasan rule-based menanyakan 5 poin termasuk nomor HP pada WhatsApp & Telegram', () => {
    for (const channel of ['WHATSAPP', 'TELEGRAM']) {
      const freshReply = buildRuleBasedReply({
        intent: 'pemesanan',
        profile: null,
        products: [{ id: 'p1', name: 'Galon 19 Liter', price: 6000 }],
        order: null,
        draft: null,
        channel,
      })
      assert.match(freshReply, /5\.\s*Nomor HP \/ WhatsApp aktif yang bisa dihubungi\?/i)
    }

    const partialReply = buildRuleBasedReply({
      intent: 'pemesanan',
      profile: null,
      products: [{ id: 'p1', name: 'Galon 19 Liter', price: 6000 }],
      order: null,
      draft: {
        customerName: 'Raffa',
        items: [],
        fulfillmentType: 'DELIVERY',
        address: 'Jalan Sudirman',
        paymentMethod: 'NON_TUNAI',
      },
      channel: 'TELEGRAM',
    })

    assert.match(partialReply, /kak Raffa/i)
    assert.match(partialReply, /Jalan Sudirman/i)
    assert.match(partialReply, /Nomor HP \/ WhatsApp aktif yang bisa dihubungi\?/i)
    assert.doesNotMatch(partialReply, /1\. Atas nama siapa/i)

    const partialWithPhoneReply = buildRuleBasedReply({
      intent: 'pemesanan',
      profile: null,
      products: [{ id: 'p1', name: 'Galon 19 Liter', price: 6000 }],
      order: null,
      draft: {
        customerName: 'Raffa',
        customerPhone: '6281234567890',
        items: [],
        fulfillmentType: 'DELIVERY',
        address: 'Jalan Sudirman',
        paymentMethod: 'NON_TUNAI',
      },
      channel: 'WHATSAPP',
    })
    assert.match(partialWithPhoneReply, /No\. HP\/WA: 6281234567890/)
    assert.doesNotMatch(partialWithPhoneReply, /Nomor HP \/ WhatsApp aktif yang bisa dihubungi\?/i)
  })
})

describe('webhook WhatsApp', () => {
  test('menolak token webhook yang salah', async () => {
    const response = await request(app)
      .post(`${webhookUrl}?token=salah`)
      .send({ sender: phone('01'), message: 'halo' })
      .expect(403)

    assert.equal(response.body.error.code, 'FORBIDDEN')
  })

  test('memproses pesan masuk, membuat draf pesanan, dan membalas', async () => {
    const sender = phone('02')

    const response = await request(app)
      .post(`${webhookUrl}?token=rahasia-uji-123`)
      .send({
        device: '628000000000',
        sender,
        name: 'Budi Pelanggan',
        message: `mau pesan 2 Galon Uji ${runId}, antar ke Jalan Melati 5`,
        timestamp: 1730000000,
        inboxid: 77,
      })
      .expect(200)

    assert.equal(response.body.status, true)

    const order = await waitFor(() =>
      prisma.order.findFirst({ where: { customerPhone: sender }, include: { items: true } }),
    )

    assert.ok(order, 'draf pesanan tidak terbuat')
    assert.equal(order.status, 'BARU')
    assert.equal(order.source, 'WHATSAPP')
    assert.equal(order.customerName, 'Budi Pelanggan')
    assert.equal(order.items.length, 1)
    assert.equal(order.items[0].productId, product.id)
    assert.equal(order.items[0].quantity, 2)
    assert.equal(order.totalAmount, 12000)

    const messages = await waitFor(async () => {
      const rows = await prisma.whatsappMessage.findMany({
        where: { sender },
        orderBy: { createdAt: 'asc' },
      })
      return rows.length >= 2 ? rows : null
    })

    assert.ok(messages, 'pesan masuk/keluar tidak tercatat')
    assert.equal(messages[0].direction, 'IN')
    assert.equal(messages[0].classificationLabel, 'pemesanan')
    assert.equal(messages[1].direction, 'OUT')
    // Mode aturan (default): balasan disusun dari templat, bukan dari model.
    assert.match(messages[1].body, /pesanan Anda sudah kami catat/i)
    assert.match(messages[1].body, new RegExp(order.orderNumber))
    assert.equal(chatCompletionCalls, 0, 'mode aturan tidak boleh memanggil model generatif')

    // Regresi: Fonnte menolak inboxid bertipe string dengan
    // "invalid/empty body value", jadi payload harus memakai integer.
    const outboundPayload = sentBodies.at(-1)
    assert.equal(typeof outboundPayload.inboxid, 'number')
    assert.equal(outboundPayload.inboxid, 77)
    assert.equal(typeof outboundPayload.typing, 'boolean')
    assert.equal(outboundPayload.target, sender)

    const linked = await prisma.whatsappMessage.findFirst({
      where: { sender, direction: 'IN' },
      select: { orderId: true },
    })
    assert.equal(linked.orderId, order.id)
  })

  test('mengabaikan percobaan ulang webhook untuk pesan yang sama', async () => {
    const sender = phone('03')
    const payload = {
      device: '628000000001',
      sender,
      message: 'berapa harga galon',
      timestamp: 1730000123,
    }

    await request(app).post(`${webhookUrl}?token=rahasia-uji-123`).send(payload).expect(200)
    await request(app).post(`${webhookUrl}?token=rahasia-uji-123`).send(payload).expect(200)

    await waitFor(async () => {
      const count = await prisma.whatsappMessage.count({ where: { sender, direction: 'IN' } })
      return count >= 1 ? true : null
    })

    await new Promise((resolve) => setTimeout(resolve, 500))

    const inbound = await prisma.whatsappMessage.count({ where: { sender, direction: 'IN' } })
    assert.equal(inbound, 1)
  })

  test('tidak membalas pantulan pesan kita sendiri (anti-loop)', async () => {
    const sender = phone('09')

    await request(app)
      .post(`${webhookUrl}?token=rahasia-uji-123`)
      .send({
        device: '628000000009',
        sender,
        name: 'Tes Loop',
        message: 'berapa harga galon isi ulang',
        timestamp: 1730002000,
      })
      .expect(200)

    const firstReply = await waitFor(async () =>
      prisma.whatsappMessage.findFirst({
        where: { sender, direction: 'OUT' },
        orderBy: { createdAt: 'desc' },
      }),
    )

    assert.ok(firstReply, 'balasan pertama tidak terkirim')
    const outsBefore = await prisma.whatsappMessage.count({ where: { sender, direction: 'OUT' } })

    // Fonnte/WhatsApp Web melaporkan balasan kita sebagai pesan masuk; ini
    // dulu memicu bot membalas dirinya sendiri tanpa henti.
    await request(app)
      .post(`${webhookUrl}?token=rahasia-uji-123`)
      .send({
        device: '628000000009',
        sender,
        name: 'Tes Loop',
        message: firstReply.body,
        timestamp: 1730002001,
      })
      .expect(200)

    await new Promise((resolve) => setTimeout(resolve, 700))

    const outsAfter = await prisma.whatsappMessage.count({ where: { sender, direction: 'OUT' } })
    assert.equal(outsAfter, outsBefore, 'bot membalas pantulan pesannya sendiri')
  })
})

describe('pesanan WhatsApp di dashboard', () => {
  test('endpoint pesanan menolak permintaan tanpa sesi', async () => {
    await request(app).get('/api/whatsapp/orders').expect(401)
    await request(app).get('/api/whatsapp/status').expect(401)
  })

  test('pesanan manual dapat dilengkapi item lalu dikonversi menjadi transaksi', async () => {
    const agent = agentFor()
    await login(agent, ownerAccount.email, ownerAccount.password)
    const customer = phone('04')

    const created = await agent
      .post('/api/whatsapp/orders')
      .send({ customerPhone: customer, customerName: 'Ibu Sari', paymentMethod: 'NON_TUNAI' })
      .expect(201)

    const orderId = created.body.data.id
    assert.ok(created.body.data.orderNumber.startsWith('ORD-'))
    assert.equal(created.body.data.totalAmount, null)

    const patched = await agent
      .patch(`/api/whatsapp/orders/${orderId}`)
      .send({ items: [{ productId: product.id, quantity: 3 }] })
      .expect(200)

    assert.equal(patched.body.data.totalAmount, 18000)
    assert.equal(patched.body.data.items[0].unitPriceSnapshot, 6000)

    const converted = await agent
      .post(`/api/whatsapp/orders/${orderId}/convert`)
      .send({})
      .expect(201)

    assert.equal(converted.body.data.order.status, 'SELESAI')
    assert.equal(converted.body.data.transaction.totalAmount, 18000)
    assert.equal(converted.body.data.transaction.paymentMethod, 'NON_TUNAI')
    assert.ok(converted.body.data.transaction.transactionNumber.startsWith('TRX-'))

    // Harga transaksi diambil dari katalog server, bukan dari pesanan.
    const detail = await agent
      .get(`/api/transactions/${converted.body.data.transaction.id}`)
      .expect(200)
    assert.equal(detail.body.data.items[0].unitPriceSnapshot, 6000)

    await agent.post(`/api/whatsapp/orders/${orderId}/convert`).send({}).expect(409)
  })

  test('konversi ditolak bila item belum ditentukan dari katalog', async () => {
    const agent = agentFor()
    await login(agent, ownerAccount.email, ownerAccount.password)

    const created = await agent
      .post('/api/whatsapp/orders')
      .send({ customerPhone: phone('05'), paymentMethod: 'TUNAI' })
      .expect(201)

    const response = await agent
      .post(`/api/whatsapp/orders/${created.body.data.id}/convert`)
      .send({})
      .expect(422)

    assert.equal(response.body.error.code, 'UNPROCESSABLE_ENTITY')
  })

  test('metode pembayaran wajib ada saat konversi', async () => {
    const agent = agentFor()
    await login(agent, ownerAccount.email, ownerAccount.password)

    const created = await agent
      .post('/api/whatsapp/orders')
      .send({
        customerPhone: phone('06'),
        items: [{ productId: product.id, quantity: 1 }],
      })
      .expect(201)

    await agent
      .post(`/api/whatsapp/orders/${created.body.data.id}/convert`)
      .send({})
      .expect(422)
  })

  test('pesanan dapat dibatalkan dengan alasan', async () => {
    const agent = agentFor()
    await login(agent, ownerAccount.email, ownerAccount.password)

    const created = await agent
      .post('/api/whatsapp/orders')
      .send({ customerPhone: phone('07') })
      .expect(201)

    const cancelled = await agent
      .post(`/api/whatsapp/orders/${created.body.data.id}/cancel`)
      .send({ reason: 'Pelanggan membatalkan pesanan' })
      .expect(200)

    assert.equal(cancelled.body.data.status, 'DIBATALKAN')
    assert.equal(cancelled.body.data.cancelReason, 'Pelanggan membatalkan pesanan')
  })
})

describe('pesan WhatsApp', () => {
  test('mengirim pesan manual dan mencatatnya', async () => {
    const agent = agentFor()
    await login(agent, ownerAccount.email, ownerAccount.password)
    const target = phone('08')

    const response = await agent
      .post('/api/whatsapp/send')
      .send({ target, message: 'Halo, pesanan Anda sedang disiapkan.' })
      .expect(201)

    assert.equal(response.body.data.direction, 'OUT')

    const stored = await prisma.whatsappMessage.count({ where: { sender: target } })
    assert.equal(stored, 1)
  })

  test('lampiran yang tidak ada menghasilkan 404', async () => {
    const agent = agentFor()
    await login(agent, ownerAccount.email, ownerAccount.password)

    await agent.get('/api/whatsapp/messages/tidak-ada/media').expect(404)
  })

  test('mode aturan tidak memanggil model generatif sama sekali', () => {
    assert.equal(chatCompletionCalls, 0)
  })
})

describe('penentuan maksud & balasan aturan', () => {
  test('mengenali maksud dari kata kunci tanpa model', () => {
    assert.equal(detectIntentByRules('berapa harga galon isi ulang'), 'harga_produk')
    assert.equal(detectIntentByRules('depot buka sampai jam berapa'), 'jam_operasional')
    assert.equal(detectIntentByRules('mau pesan 2 galon besok'), 'pemesanan')
    assert.equal(detectIntentByRules('pesanan saya belum sampai'), 'keluhan')
    assert.equal(detectIntentByRules('alamat depotnya dimana'), 'informasi_umum')
    assert.equal(detectIntentByRules('hmm'), null)
  })

  test('label model dipakai bila yakin, aturan dipakai bila layanan klasifikasi mati', () => {
    assert.equal(
      resolveIntent('terserah kamu', {
        available: true,
        label: 'keluhan',
        needsClarification: false,
      }),
      'keluhan',
    )
    assert.equal(resolveIntent('berapa harga galon', { available: false }), 'harga_produk')
    assert.equal(
      resolveIntent('berapa harga galon', {
        available: true,
        label: 'lainnya',
        needsClarification: false,
      }),
      'harga_produk',
    )
    assert.equal(resolveIntent('terserah kamu', { available: false }), 'lainnya')
  })

  test('balasan harga memakai harga dari database', () => {
    const reply = buildRuleBasedReply({
      intent: 'harga_produk',
      profile: { name: 'Depot Uji', phone: '08123' },
      products: [{ name: 'Galon 19 Liter', price: 6000, description: null }],
    })

    assert.match(reply, /Galon 19 Liter: Rp\s?6\.000/)
    assert.match(reply, /Kontak: Telepon 08123/)
  })

  test('balasan jam operasional jujur bila data belum diisi', () => {
    const reply = buildRuleBasedReply({ intent: 'jam_operasional', profile: {}, products: [] })
    assert.match(reply, /belum diisi/i)
  })
})

describe('human handover & continuous order extraction', () => {
  test('bot tidak membalas saat admin manusia mengambil alih percakapan (human handover)', async () => {
    const sender = phone('99')

    // 1) Admin manusia mengirim pesan ke pelanggan
    await prisma.whatsappMessage.create({
      data: {
        direction: 'OUT',
        sender,
        body: 'Halo kak, saya admin depot. Ada yang bisa dibantu?',
        contactName: 'Admin Depot',
        classificationLabel: 'HUMAN_ADMIN',
      },
    })

    const initialSentCount = sentBodies.length

    // 2) Pelanggan membalas pesan admin
    await request(app)
      .post(`${webhookUrl}?token=rahasia-uji-123`)
      .send({
        device: '628000000000',
        sender,
        name: 'Pelanggan Handover',
        message: 'Iya mas saya mau tanya jam buka depot hari ini jam berapa',
        timestamp: 1730000999,
      })
      .expect(200)

    // Tunggu sejenak
    await new Promise((resolve) => setTimeout(resolve, 500))

    // 3) Bot harus TIDAK mengirim pesan keluar apapun ke Fonnte karena sedang diambil alih admin
    assert.equal(sentBodies.length, initialSentCount, 'bot tidak boleh membalas saat admin mengambil alih percakapan')

    // Namun pesan masuk pelanggan tetap tercatat di database
    const recorded = await prisma.whatsappMessage.findFirst({
      where: { sender, direction: 'IN' },
      orderBy: { createdAt: 'desc' },
    })
    assert.ok(recorded, 'pesan masuk tetap harus dicatat')
    assert.match(recorded.body, /jam buka depot/i)
  })

  test('pesanan tetap otomatis tercatat ke dashboard meskipun dalam percakapan dengan admin', async () => {
    const sender = phone('98')

    // Admin sedang aktif
    await prisma.whatsappMessage.create({
      data: {
        direction: 'OUT',
        sender,
        body: 'Halo kak, pesanan sebelumnya sudah diantar ya.',
        contactName: 'Admin Depot',
        classificationLabel: 'HUMAN_ADMIN',
      },
    })

    // Pelanggan memesan dalam percakapan: "mau pesan 2 Galon Uji <runId>, antar ke Jl Mawar 10"
    await request(app)
      .post(`${webhookUrl}?token=rahasia-uji-123`)
      .send({
        device: '628000000000',
        sender,
        name: 'Pelanggan Langsung',
        message: `mau pesan 2 Galon Uji ${runId}, antar ke Jl Mawar 10`,
        timestamp: 1730001000,
      })
      .expect(200)

    const order = await waitFor(() =>
      prisma.order.findFirst({ where: { customerPhone: sender }, include: { items: true } }),
    )

    assert.ok(order, 'pesanan dari percakapan harus tetap otomatis tercatat ke dashboard')
    assert.equal(order.status, 'BARU')
    assert.equal(order.items[0].quantity, 2)
    assert.match(order.address, /Jl Mawar 10/i)
  })

  test('WhatsApp menyimpan nomor HP eksplisit dari pesan bernomor bila pelanggan menyebutkannya', async () => {
    const sender = phone('97')
    const explicitPhone = '6281277788899'
    testPhones.push(explicitPhone)

    await request(app)
      .post(`${webhookUrl}?token=rahasia-uji-123`)
      .send({
        device: '628000000000',
        sender,
        name: 'Budi WA',
        message: `1. Budi WA\n2. 2 Galon Uji ${runId}\n3. Jl Anggrek No. 4\n4. Tunai\n5. 0812-7778-8899`,
        timestamp: 1730001050,
      })
      .expect(200)

    const order = await waitFor(() =>
      prisma.order.findFirst({ where: { customerPhone: explicitPhone }, include: { items: true } }),
    )
    assert.ok(order, 'pesanan WA dengan nomor HP eksplisit harus tercatat')
    assert.equal(order.customerPhone, explicitPhone)
    assert.equal(order.items[0].quantity, 2)
  })
})

