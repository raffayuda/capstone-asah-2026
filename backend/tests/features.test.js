import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import { after, before, describe, test } from 'node:test'

process.env.NODE_ENV = 'test'
process.env.TELEGRAM_BOT_TOKEN = 'test_tg_token_123'
process.env.TELEGRAM_BOT_ENABLED = 'true'
process.env.TELEGRAM_WEBHOOK_SECRET = 'tg_secret_test_abc'
process.env.TELEGRAM_REPLY_MODE = 'rules'
process.env.TELEGRAM_AUTO_ORDER = 'true'
process.env.OPENROUTER_API_KEY = 'test_openrouter_key_features'

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

const tgRequests = []
let mlRequests = []
let mockVisionContent = null

const mockServer = http.createServer(async (req, res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const raw = Buffer.concat(chunks).toString('utf8')

  if (req.url.startsWith('/bot')) {
    tgRequests.push({ method: req.method, url: req.url, body: raw })

    if (req.url.endsWith('/getMe')) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, result: { id: 999, username: 'tirtamandiri_bot', first_name: 'Tirta' } }))
      return
    }
    if (req.url.endsWith('/getFile')) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, result: { file_id: 'file_123', file_path: 'photos/proof.png' } }))
      return
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ ok: true, result: { message_id: 777 } }))
    return
  }

  if (req.url.startsWith('/file/bot')) {
    res.writeHead(200, { 'Content-Type': 'image/png' })
    res.end(ONE_PIXEL_PNG)
    return
  }

  if (req.url === '/predict-water-quality') {
    mlRequests.push({ url: req.url, body: JSON.parse(raw || '{}') })
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(
      JSON.stringify({
        risk_status: 'AMAN',
        reasons: ['pH 7.1 berada dalam rentang ideal.', 'Analisis visual foto tampak jernih.'],
        recommended_action: 'Kualitas air terpantau normal.',
        tabular_prediction: {
          potable_probability: 0.78,
          predicted_potable: true,
          measured_features: ['ph', 'Solids'],
          imputed_features: [],
        },
        image_prediction: {
          visual_label: 'CLEAN',
          clean_probability: 0.92,
          dirty_probability: 0.08,
          stats: { brightness: 0.9 },
        },
      }),
    )
    return
  }

  if (req.url.endsWith('/chat/completions')) {
    if (!mockVisionContent) {
      res.writeHead(404)
      res.end()
      return
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(
      JSON.stringify({
        model: 'mock/vision-features',
        choices: [{ message: { role: 'assistant', content: mockVisionContent } }],
      }),
    )
    return
  }

  res.writeHead(404)
  res.end()
})

await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve))
const port = mockServer.address().port
process.env.TELEGRAM_API_URL = `http://127.0.0.1:${port}`
process.env.ML_SERVICE_URL = `http://127.0.0.1:${port}`
process.env.OPENROUTER_BASE_URL = `http://127.0.0.1:${port}`

const { default: request } = await import('supertest')
const { createApp } = await import('../src/app.js')
const { createInternalUser } = await import('../src/lib/auth-config.js')
const { prisma } = await import('../src/lib/prisma.js')
const { proofAbsolutePath } = await import('../src/lib/upload.js')
const { waterPhotoAbsolutePath } = await import('../src/lib/water-quality-service.js')

const app = createApp()
let ownerAgent
let originalSetting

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
  await prisma.product.upsert({
    where: { id: 'test-galon-19' },
    update: { isActive: true, price: 6000 },
    create: { id: 'test-galon-19', name: 'Galon 19 Liter', price: 6000, isActive: true },
  })
  await createInternalUser({
    name: 'Tester Owner',
    email: 'wq-owner@test.local',
    username: 'wqowner_test',
    password: 'password123',
    role: 'OWNER',
  }).catch(() => {})
  ownerAgent = request.agent(app)
  await ownerAgent
    .post('/api/auth/sign-in/email')
    .send({ email: 'wq-owner@test.local', password: 'password123' })
    .expect(200)
})

after(async () => {
  await prisma.waterQualityCheck.deleteMany({ where: { notes: 'test_check_auto' } })
  await prisma.aiInteractionLog.deleteMany({ where: { channel: 'VISION_OCR', model: 'mock/vision-features' } }).catch(() => {})
  await prisma.telegramMessage.deleteMany({ where: { chatId: { in: ['888111222', '777222333'] } } })
  await prisma.orderItem.deleteMany({ where: { order: { customerPhone: { in: ['6281299988877', '6281355566677'] } } } })
  await prisma.order.deleteMany({ where: { customerPhone: { in: ['6281299988877', '6281355566677'] } } })
  await prisma.customer.deleteMany({ where: { phone: { in: ['6281299988877', '6281355566677'] } } })
  await prisma.product.deleteMany({ where: { id: 'test-galon-19' } }).catch(() => {})
  await prisma.user.deleteMany({ where: { email: 'wq-owner@test.local' } })
  await prisma.aiSetting.deleteMany({ where: { id: 'ai' } })
  if (originalSetting) {
    const { id, updatedAt, ...rest } = originalSetting
    await prisma.aiSetting.create({ data: { id: 'ai', ...rest } })
  }
  await new Promise((resolve) => mockServer.close(resolve))
})

describe('Water Quality & Telegram Bot', () => {
  test('Telegram webhook menolak secret token yang salah', async () => {
    await request(app)
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'salah')
      .send({ update_id: 1 })
      .expect(403)
  })

  test('Telegram bot menerima kontak, membuat pesanan NON_TUNAI + kirim foto QRIS, dan menerima foto bukti bayar', async () => {
    tgRequests.length = 0

    // 1. User kirim kontak HP
    await request(app)
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'tg_secret_test_abc')
      .send({
        update_id: 90001,
        message: {
          message_id: 1,
          chat: { id: 888111222, type: 'private' },
          from: { id: 888111222, first_name: 'Budi', username: 'budi_tg', is_bot: false },
          contact: { phone_number: '081299988877', first_name: 'Budi' },
        },
      })
      .expect(200)

    // 2. User pesan galon non-tunai (harus buat order TELEGRAM & kirim foto QRIS via sendPhoto)
    await request(app)
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'tg_secret_test_abc')
      .send({
        update_id: 90002,
        message: {
          message_id: 2,
          chat: { id: 888111222, type: 'private' },
          from: { id: 888111222, first_name: 'Budi', username: 'budi_tg', is_bot: false },
          text: 'Saya mau pesan 2 galon 19 liter, diantar ke Jl Mawar No 10, bayar QRIS atas nama Budi',
        },
      })
      .expect(200)

    const order = await prisma.order.findFirst({
      where: { customerPhone: '6281299988877', source: 'TELEGRAM' },
      orderBy: { createdAt: 'desc' },
    })
    assert.ok(order, 'Pesanan Telegram harus terbuat')
    assert.equal(order.paymentMethod, 'NON_TUNAI')
    assert.ok(tgRequests.some((r) => r.url.endsWith('/sendPhoto')), 'Bot harus mengirim foto QRIS via sendPhoto')

    // 3. User kirim foto bukti pembayaran ke Telegram
    await request(app)
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'tg_secret_test_abc')
      .send({
        update_id: 90003,
        message: {
          message_id: 3,
          chat: { id: 888111222, type: 'private' },
          from: { id: 888111222, first_name: 'Budi', username: 'budi_tg', is_bot: false },
          photo: [{ file_id: 'file_123', width: 200, height: 200 }],
          caption: 'Ini bukti transfer saya',
        },
      })
      .expect(200)

    const updatedOrder = await prisma.order.findUnique({
      where: { id: order.id },
      include: { proof: true },
    })
    assert.equal(updatedOrder.paymentStatus, 'MENUNGGU_VERIFIKASI')
    assert.ok(updatedOrder.proof, 'OrderPaymentProof harus terlampir dari foto Telegram')
    assert.ok(updatedOrder.proof.imageData?.length > 0, 'imageData harus tersimpan persisten di DB')

    // Simulasikan hilangnya berkas /tmp serverless: bukti tetap 200 dari database & fallback Telegram
    fs.rmSync(proofAbsolutePath(updatedOrder.proof.storageKey), { force: true })
    const proofFromDb = await ownerAgent.get(`/api/orders/${order.id}/proof`).expect(200)
    assert.equal(Buffer.compare(proofFromDb.body, ONE_PIXEL_PNG), 0)

    await prisma.orderPaymentProof.update({ where: { orderId: order.id }, data: { imageData: null } })
    await prisma.telegramMessage.updateMany({ where: { orderId: order.id }, data: { mediaData: null } })
    const proofRecovered = await ownerAgent.get(`/api/orders/${order.id}/proof`).expect(200)
    assert.equal(Buffer.compare(proofRecovered.body, ONE_PIXEL_PNG), 0)
    const refilled = await prisma.orderPaymentProof.findUnique({
      where: { orderId: order.id },
      select: { imageData: true },
    })
    assert.ok(refilled?.imageData?.length > 0, 'imageData harus ter-backfill otomatis dari Telegram file_id')

    // 4. Uji format bernomor (kasus nyata): 1. Raffa / 2. 19L / 3. diantar ( Jalan Sudirman ) / 4. non-tunai (qris)
    tgRequests.length = 0
    await request(app)
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'tg_secret_test_abc')
      .send({
        update_id: 90004,
        message: {
          message_id: 4,
          chat: { id: 888111222, type: 'private' },
          from: { id: 888111222, first_name: 'Raffa', username: 'raffa_tg', is_bot: false },
          text: '1. Raffa\n2. 19L\n3. diantar ( Jalan Sudirman )\n4. non-tunai (qris)',
        },
      })
      .expect(200)

    const tgReplyPhoto = tgRequests.find((r) => r.url.endsWith('/sendPhoto'))
    assert.ok(tgReplyPhoto, 'Bot harus kirim QRIS beserta rincian pesanan')
    assert.doesNotMatch(tgReplyPhoto.body || '', /Atas nama siapa pemesanannya\?/i)

    // 5. Setelah order selesai (dan bahkan jika ada order WEB lain), sapaan pesan baru tidak boleh membajak order lama
    await prisma.order.create({
      data: {
        orderNumber: 'ORD-TEST-WEB-HIJACK',
        source: 'WEB',
        status: 'BARU',
        fulfillmentType: 'PICKUP',
        customerId: order.customerId,
        customerName: 'Pesanan Web Palsu',
        customerPhone: '6281299988877',
        paymentMethod: 'NON_TUNAI',
      },
    })

    tgRequests.length = 0
    await request(app)
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'tg_secret_test_abc')
      .send({
        update_id: 90005,
        message: {
          message_id: 5,
          chat: { id: 888111222, type: 'private' },
          from: { id: 888111222, first_name: 'Raffa', username: 'raffa_tg', is_bot: false },
          text: 'halo saya mau pesen galon',
        },
      })
      .expect(200)

    const greetingReply = tgRequests.find((r) => r.url.endsWith('/sendMessage'))
    assert.ok(greetingReply, 'Bot harus membalas dengan formulir pesanan baru, bukan foto QRIS order lama')
    assert.match(greetingReply.body || '', /Atas nama siapa pemesanannya\?/i)
    assert.doesNotMatch(greetingReply.body || '', /Pesanan Web Palsu|ORD-TEST-WEB-HIJACK/i)

    // 6. User baru Telegram (belum pernah kirim kontak) mulai memesan -> harus ditanya ke-5 poin termasuk nomor HP + tombol kontak
    tgRequests.length = 0
    await request(app)
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'tg_secret_test_abc')
      .send({
        update_id: 90006,
        message: {
          message_id: 1,
          chat: { id: 777222333, type: 'private' },
          from: { id: 777222333, first_name: 'Siti', username: 'siti_tg', is_bot: false },
          text: 'halo mau pesan galon',
        },
      })
      .expect(200)

    const newTgReply = tgRequests.find((r) => r.url.endsWith('/sendMessage'))
    assert.ok(newTgReply, 'Bot Telegram harus membalas user baru dengan form 5 pertanyaan')
    assert.match(newTgReply.body || '', /5\.\s*Nomor HP \/ WhatsApp aktif yang bisa dihubungi\?/i)
    assert.match(newTgReply.body || '', /Bagikan Nomor HP \/ WhatsApp/i)

    // 7. User baru menjawab lengkap dengan nomor HP pada poin 5 -> order Telegram harus langsung tercatat
    tgRequests.length = 0
    await request(app)
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'tg_secret_test_abc')
      .send({
        update_id: 90007,
        message: {
          message_id: 2,
          chat: { id: 777222333, type: 'private' },
          from: { id: 777222333, first_name: 'Siti', username: 'siti_tg', is_bot: false },
          text: '1. Siti\n2. 2 galon 19L\n3. Jl Kenanga No 8\n4. Tunai\n5. 0813-5556-6677',
        },
      })
      .expect(200)

    const sitiOrder = await prisma.order.findFirst({
      where: { customerPhone: '6281355566677', source: 'TELEGRAM' },
      include: { items: true },
    })
    assert.ok(sitiOrder, 'Pesanan Telegram dari input nomor HP teks harus tercatat')
    assert.equal(sitiOrder.items[0].quantity, 2)

    // 8. Siti mengirim foto bukan bukti transfer (selfie/acak) -> Vision AI menandai BUKAN_STRUK di Telegram DAN Dashboard + Web Pelanggan
    mockVisionContent = JSON.stringify({
      isPaymentReceipt: false,
      detectedAmount: null,
      recipientName: null,
      channel: null,
      statusText: null,
      summary: 'Foto menampilkan wajah/bukan struk transfer.',
    })
    await prisma.order.update({
      where: { id: sitiOrder.id },
      data: { paymentMethod: 'NON_TUNAI', paymentStatus: 'MENUNGGU_PEMBAYARAN' },
    })
    tgRequests.length = 0
    await request(app)
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'tg_secret_test_abc')
      .send({
        update_id: 90008,
        message: {
          message_id: 3,
          chat: { id: 777222333, type: 'private' },
          from: { id: 777222333, first_name: 'Siti', username: 'siti_tg', is_bot: false },
          photo: [{ file_id: 'file_not_receipt', width: 200, height: 200 }],
          caption: 'Ini fotonya',
        },
      })
      .expect(200)
    mockVisionContent = null

    const tgWarnReply = tgRequests.find((r) => r.url.endsWith('/sendMessage'))
    assert.match(tgWarnReply?.body || '', /bukan bukti transfer\/QRIS/i)

    const summaryRes = await ownerAgent.get('/api/orders/summary').expect(200)
    assert.ok(summaryRes.body.data.flaggedProof >= 1, 'flaggedProof di ringkasan dashboard harus mencatat bukti tidak sesuai')

    const listRes = await ownerAgent.get('/api/orders').query({ search: sitiOrder.orderNumber }).expect(200)
    const listedOrder = listRes.body.data.items.find((row) => row.id === sitiOrder.id)
    assert.match(listedOrder?.proof?.note || '', /BUKAN STRUK/)

    const detailRes = await ownerAgent.get(`/api/orders/${sitiOrder.id}`).expect(200)
    const uploadEvent = detailRes.body.data.events.find((ev) => ev.status === 'BUKTI_DIUPLOAD')
    assert.match(uploadEvent?.note || '', /BUKAN STRUK/)

    const pubRes = await request(app)
      .get(`/api/public/orders/${sitiOrder.orderNumber}`)
      .query({ token: detailRes.body.data.accessToken || sitiOrder.accessToken })
      .expect(200)
    assert.match(pubRes.body.data.proof?.note || '', /BUKAN STRUK/)
  })

  test('Water quality overview, upload foto + pH + TDS, dan catat backwash filter', async () => {
    const overviewRes = await ownerAgent.get('/api/water-quality/overview').expect(200)
    assert.ok(overviewRes.body.data.filters.length >= 1)
    const filterId = overviewRes.body.data.filters[0].id

    mlRequests = []
    const checkRes = await ownerAgent
      .post('/api/water-quality/checks')
      .field('filterId', filterId)
      .field('ph', '7.1')
      .field('tdsPpm', '45')
      .field('notes', 'test_check_auto')
      .attach('photo', ONE_PIXEL_PNG, { filename: 'sample.png', contentType: 'image/png' })
      .expect(201)

    assert.equal(checkRes.body.data.riskStatus, 'AMAN')
    assert.equal(checkRes.body.data.visualLabel, 'CLEAN')
    assert.ok(checkRes.body.data.photoStorageKey)
    assert.equal('photoData' in checkRes.body.data, false)

    fs.rmSync(waterPhotoAbsolutePath(checkRes.body.data.photoStorageKey), { force: true })
    const waterPhotoRes = await ownerAgent
      .get(`/api/water-quality/checks/${checkRes.body.data.id}/photo`)
      .expect(200)
    assert.equal(Buffer.compare(waterPhotoRes.body, ONE_PIXEL_PNG), 0)

    await ownerAgent
      .post(`/api/water-quality/filters/${filterId}/service`)
      .send({ action: 'BACKWASH' })
      .expect(200)
  })

  test('Owner dapat mengganti, menyajikan, dan mereset foto QRIS & nama A/N', async () => {
    const previous = await prisma.depotProfile.findUnique({ where: { id: 'depot' } })
    if (!previous) {
      await prisma.depotProfile.create({
        data: { id: 'depot', name: 'Depot Air Minum Test', isPublishedOnWebsite: true },
      })
    }

    try {
      // File teks yang menyamar sebagai PNG harus ditolak oleh validasi magic bytes
      await ownerAgent
        .post('/api/depot-profile/qris')
        .attach('qris', Buffer.from('not-a-real-png-content'), {
          filename: 'fake.png',
          contentType: 'image/png',
        })
        .expect(422)

      // Unggah PNG asli + nama merchant QRIS baru
      const uploadRes = await ownerAgent
        .post('/api/depot-profile/qris')
        .field('qrisMerchantName', 'TIRTA MANDIRI BARU')
        .attach('qris', ONE_PIXEL_PNG, { filename: 'custom-qris.png', contentType: 'image/png' })
        .expect(200)

      assert.equal(uploadRes.body.data.hasCustomQris, true)
      assert.equal(uploadRes.body.data.qrisMerchantName, 'TIRTA MANDIRI BARU')
      assert.equal('qrisImageDataUrl' in uploadRes.body.data, false)

      // Endpoint publik menyajikan gambar QRIS baru dari database
      const qrisImgRes = await request(app).get('/api/public/qris.png').expect(200)
      assert.equal(qrisImgRes.headers['content-type'], 'image/png')
      assert.ok(Buffer.compare(qrisImgRes.body, ONE_PIXEL_PNG) === 0)

      const cfgRes = await request(app).get('/api/public/order-config').expect(200)
      assert.equal(cfgRes.body.data.qrisMerchantName, 'TIRTA MANDIRI BARU')
      assert.equal(cfgRes.body.data.hasCustomQris, true)
      assert.ok(cfgRes.body.data.qrisVersion)

      // GET /depot-profile tidak boleh membocorkan string base64 raksasa
      const profRes = await ownerAgent.get('/api/depot-profile').expect(200)
      assert.equal(profRes.body.data.hasCustomQris, true)
      assert.equal('qrisImageDataUrl' in profRes.body.data, false)

      // Reset ke QRIS default
      const resetRes = await ownerAgent.delete('/api/depot-profile/qris').expect(200)
      assert.equal(resetRes.body.data.hasCustomQris, false)
      assert.equal(resetRes.body.data.qrisMerchantName, 'RAFFA NAGOK')

      // Endpoint publik kembali menyajikan QRIS default disk (bukan pixel uji lagi)
      const defaultImgRes = await request(app).get('/api/public/qris.png').expect(200)
      assert.ok(Buffer.compare(defaultImgRes.body, ONE_PIXEL_PNG) !== 0)
    } finally {
      if (previous) {
        await prisma.depotProfile.update({
          where: { id: 'depot' },
          data: {
            qrisImageDataUrl: previous.qrisImageDataUrl ?? null,
            qrisMerchantName: previous.qrisMerchantName ?? null,
            qrisUpdatedAt: previous.qrisUpdatedAt ?? null,
          },
        })
      } else {
        await prisma.depotProfile.deleteMany({ where: { id: 'depot' } })
      }
    }
  })
})
