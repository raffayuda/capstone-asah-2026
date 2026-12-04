import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import http from 'node:http'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, test } from 'node:test'

process.env.NODE_ENV = 'test'
process.env.SEED_DEMO_DATA = 'false'
process.env.CLIENT_ORIGIN = 'http://localhost:5173'

const MOCK_API_KEY = 'test_sumopod_api_key_123'
const MOCK_WEBHOOK_TOKEN = 'whtok_test_token_456'
const MOCK_WEBHOOK_SECRET = 'whsec_' + Buffer.from('test_svix_secret_key_32_bytes_ok!').toString('base64')

process.env.SUMOPOD_API_KEY = MOCK_API_KEY
process.env.SUMOPOD_WEBHOOK_TOKEN = MOCK_WEBHOOK_TOKEN
process.env.SUMOPOD_WEBHOOK_SECRET = MOCK_WEBHOOK_SECRET
process.env.SUMOPOD_PAYMENT_METHOD = 'QRIS'

let mockPort = 0
let lastSumopodRequest = null
const mockServer = http.createServer((req, res) => {
  let raw = ''
  req.on('data', (chunk) => {
    raw += chunk
  })
  req.on('end', () => {
    const send = (status, payload) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(payload))
    }

    if (req.url === '/api/v1/payments' && req.method === 'POST') {
      const parsedBody = JSON.parse(raw)
      lastSumopodRequest = {
        headers: req.headers,
        body: parsedBody,
      }

      send(200, {
        payment_id: `pay_${randomUUID().slice(0, 8)}`,
        order_id: parsedBody.order_id,
        amount: parsedBody.amount,
        fee: 300,
        net_amount: parsedBody.amount - 300,
        payment_link_url: `https://pay.sumopod.com/checkout/${randomUUID().slice(0, 8)}`,
        status: 'PENDING',
        expires_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      })
      return
    }

    send(404, { message: 'Not found' })
  })
})

await new Promise((resolve) => {
  mockServer.listen(0, '127.0.0.1', () => {
    mockPort = mockServer.address().port
    process.env.SUMOPOD_BASE_URL = `http://127.0.0.1:${mockPort}`
    resolve()
  })
})

const { default: request } = await import('supertest')
const { createApp } = await import('../src/app.js')
const { prisma } = await import('../src/lib/prisma.js')
const { createInternalUser } = await import('../src/lib/auth-config.js')

const app = createApp()
const runId = randomUUID().slice(0, 8)

const ownerAccount = {
  name: 'Owner Payment Test',
  email: `owner-pay-${runId}@test.local`,
  username: `ownerpay${runId}`,
  password: 'owner12345',
  role: 'OWNER',
}

let ownerUser = null
let testProduct = null
const createdOrderIds = []
const testPhoneSuffix = String(Date.now()).slice(-6)
const payPhone = (tag) => `08199${testPhoneSuffix}${tag}`

before(async () => {
  await prisma.depotProfile.upsert({
    where: { id: 'depot' },
    update: {},
    create: { id: 'depot', name: 'Depot Tirta Mandiri Test' },
  })
  ownerUser = await createInternalUser(ownerAccount)

  testProduct = await prisma.product.create({
    data: {
      name: `Air Galon Test ${runId}`,
      price: 15000,
      isActive: true,
    },
  })
})

after(async () => {
  if (createdOrderIds.length > 0) {
    await prisma.paymentIntent.deleteMany({ where: { orderId: { in: createdOrderIds } } })
    await prisma.orderPaymentProof.deleteMany({ where: { orderId: { in: createdOrderIds } } })
    await prisma.orderEvent.deleteMany({ where: { orderId: { in: createdOrderIds } } })
    await prisma.orderItem.deleteMany({ where: { orderId: { in: createdOrderIds } } })
    await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } })
  }
  await prisma.customer.deleteMany({ where: { phone: { startsWith: `628199${testPhoneSuffix}` } } })
  if (testProduct?.id) {
    await prisma.product.deleteMany({ where: { id: testProduct.id } })
  }
  if (ownerUser?.id) {
    await prisma.session.deleteMany({ where: { userId: ownerUser.id } })
    await prisma.account.deleteMany({ where: { userId: ownerUser.id } })
    await prisma.user.deleteMany({ where: { id: ownerUser.id } })
  }
  mockServer.close()
})

async function login(agent) {
  await agent
    .post('/api/auth/sign-in/email')
    .send({ email: ownerAccount.email, password: ownerAccount.password })
    .expect(200)
}

describe('SumoPod QRIS Sandbox Payment', () => {
  test('publik order-config melaporkan QRIS aktif saat SUMOPOD_API_KEY terisi', async () => {
    const res = await request(app).get('/api/public/order-config').expect(200)
    assert.equal(res.body.data.qrisEnabled, true)
    assert.equal(res.body.data.paymentProvider, 'SUMOPOD')
  })

  test('pelanggan dapat membuat tautan pembayaran QRIS untuk pesanan non-tunai', async () => {
    // 1. Buat pesanan publik
    const orderRes = await request(app)
      .post('/api/public/orders')
      .send({
        customerName: 'Budi Santoso',
        customerPhone: payPhone('01'),
        fulfillmentType: 'PICKUP',
        paymentMethod: 'NON_TUNAI',
        items: [{ productId: testProduct.id, quantity: 2 }],
      })
      .expect(201)

    const order = orderRes.body.data
    createdOrderIds.push(order.id)
    assert.ok(order.orderNumber)
    assert.ok(order.accessToken)
    assert.equal(order.paymentStatus, 'BELUM_BAYAR')

    // 2. Minta pembuatan QRIS
    const payRes = await request(app)
      .post(`/api/public/orders/${order.orderNumber}/pay?token=${order.accessToken}`)
      .expect(201)

    assert.ok(payRes.body.data.paymentUrl)
    assert.ok(payRes.body.data.providerPaymentId)
    assert.equal(payRes.body.data.status, 'PENDING')

    // Periksa bahwa permintaan ke SumoPod sandbox dikirim dengan benar
    assert.ok(lastSumopodRequest)
    assert.equal(lastSumopodRequest.headers['x-api-key'], MOCK_API_KEY)
    assert.ok(lastSumopodRequest.body.order_id.startsWith(order.orderNumber))
    assert.equal(lastSumopodRequest.body.amount, order.totalAmount)
    assert.equal(lastSumopodRequest.body.payment_method_type_code, 'QRIS')

    // 3. Panggilan ulang sebelum kedaluwarsa mengembalikan URL yang sama (reused)
    const repeatPay = await request(app)
      .post(`/api/public/orders/${order.orderNumber}/pay?token=${order.accessToken}`)
      .expect(200)

    assert.equal(repeatPay.body.data.reused, true)
    assert.equal(repeatPay.body.data.paymentUrl, payRes.body.data.paymentUrl)
  })

  test('webhook menolak permintaan tanpa token atau signature yang valid', async () => {
    await request(app)
      .post('/api/public/payments/sumopod/webhook')
      .send({ event_type: 'payment.completed', data: { payment_id: 'dummy' } })
      .expect(401)
  })

  test('webhook memproses payment.completed via X-Webhook-Token dan melunaskan pesanan', async () => {
    // 1. Buat pesanan
    const orderRes = await request(app)
      .post('/api/public/orders')
      .send({
        customerName: 'Siti Aminah',
        customerPhone: payPhone('02'),
        fulfillmentType: 'PICKUP',
        paymentMethod: 'NON_TUNAI',
        items: [{ productId: testProduct.id, quantity: 1 }],
      })
      .expect(201)

    const order = orderRes.body.data
    createdOrderIds.push(order.id)

    // 2. Buat pembayaran QRIS
    const payRes = await request(app)
      .post(`/api/public/orders/${order.orderNumber}/pay?token=${order.accessToken}`)
      .expect(201)

    const paymentId = payRes.body.data.providerPaymentId

    // 3. Kirim webhook payment.completed dengan X-Webhook-Token
    const webhookRes = await request(app)
      .post('/api/public/payments/sumopod/webhook')
      .set('X-Webhook-Token', MOCK_WEBHOOK_TOKEN)
      .send({
        event_type: 'payment.completed',
        data: {
          payment_id: paymentId,
          amount: order.totalAmount,
          fee: 300,
          net_amount: order.totalAmount - 300,
          paid_at: new Date().toISOString(),
        },
      })
      .expect(200)

    assert.equal(webhookRes.body.received, true)
    assert.equal(webhookRes.body.handled, true)

    // 4. Periksa status pesanan di database sudah LUNAS
    const updatedOrder = await prisma.order.findUnique({
      where: { id: order.id },
      include: { events: true },
    })
    assert.equal(updatedOrder.paymentStatus, 'LUNAS')
    assert.ok(updatedOrder.paidAt)
    assert.ok(updatedOrder.events.some((e) => e.status === 'PEMBAYARAN_DITERIMA'))

    // 5. Idempotensi: webhook yang sama tidak error
    const repeatWebhook = await request(app)
      .post('/api/public/payments/sumopod/webhook')
      .set('X-Webhook-Token', MOCK_WEBHOOK_TOKEN)
      .send({
        event_type: 'payment.completed',
        data: {
          payment_id: paymentId,
        },
      })
      .expect(200)

    assert.equal(repeatWebhook.body.reason, 'already_processed')
  })

  test('webhook memproses verifikasi Svix signature dengan benar', async () => {
    // 1. Buat pesanan
    const orderRes = await request(app)
      .post('/api/public/orders')
      .send({
        customerName: 'Joko Widodo',
        customerPhone: payPhone('03'),
        fulfillmentType: 'PICKUP',
        paymentMethod: 'NON_TUNAI',
        items: [{ productId: testProduct.id, quantity: 1 }],
      })
      .expect(201)

    const order = orderRes.body.data
    createdOrderIds.push(order.id)

    const payRes = await request(app)
      .post(`/api/public/orders/${order.orderNumber}/pay?token=${order.accessToken}`)
      .expect(201)

    const paymentId = payRes.body.data.providerPaymentId

    const payload = JSON.stringify({
      type: 'payment.completed',
      data: {
        payment_id: paymentId,
        amount: order.totalAmount,
      },
    })

    const svixId = `msg_${randomUUID().slice(0, 8)}`
    const svixTimestamp = Math.floor(Date.now() / 1000).toString()
    const secretBytes = Buffer.from(MOCK_WEBHOOK_SECRET.replace(/^whsec_/, ''), 'base64')
    const signature = crypto
      .createHmac('sha256', secretBytes)
      .update(`${svixId}.${svixTimestamp}.${payload}`)
      .digest('base64')

    await request(app)
      .post('/api/public/payments/sumopod/webhook')
      .set('svix-id', svixId)
      .set('svix-timestamp', svixTimestamp)
      .set('svix-signature', `v1,${signature}`)
      .set('Content-Type', 'application/json')
      .send(payload)
      .expect(200)

    const updated = await prisma.order.findUnique({ where: { id: order.id } })
    assert.equal(updated.paymentStatus, 'LUNAS')
  })

  test('staff depot dapat membuat tautan QRIS lewat endpoint privat /api/orders/:id/pay', async () => {
    const agent = request.agent(app)
    await login(agent)

    const orderRes = await request(app)
      .post('/api/public/orders')
      .send({
        customerName: 'Pelanggan Kasir',
        customerPhone: payPhone('04'),
        fulfillmentType: 'PICKUP',
        paymentMethod: 'NON_TUNAI',
        items: [{ productId: testProduct.id, quantity: 2 }],
      })
      .expect(201)

    const order = orderRes.body.data
    createdOrderIds.push(order.id)

    const staffPayRes = await agent
      .post(`/api/orders/${order.id}/pay`)
      .expect(201)

    assert.ok(staffPayRes.body.data.paymentUrl)
    assert.ok(staffPayRes.body.data.providerPaymentId)
  })
})
