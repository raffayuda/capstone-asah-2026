import assert from 'node:assert/strict'
import http from 'node:http'
import { after, describe, test } from 'node:test'

process.env.NODE_ENV = 'test'
process.env.OPENROUTER_API_KEY = 'test-vision-key'

let nextVisionResponse = null
let capturedRequests = []

const mockServer = http.createServer(async (req, res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const payload = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
  capturedRequests.push(payload)

  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(
    JSON.stringify({
      model: payload.model || 'mock/vision',
      choices: [
        {
          message: {
            role: 'assistant',
            content: nextVisionResponse,
          },
        },
      ],
    }),
  )
})

await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve))
const port = mockServer.address().port
process.env.OPENROUTER_BASE_URL = `http://127.0.0.1:${port}`

const startedAt = new Date()
const { analyzePaymentProof, describeWaterPhoto } = await import('../src/lib/ai/vision.js')
const { prisma } = await import('../src/lib/prisma.js')

after(async () => {
  await prisma.aiInteractionLog
    .deleteMany({
      where: {
        channel: { in: ['VISION_WATER', 'VISION_OCR'] },
        createdAt: { gte: startedAt },
      },
    })
    .catch(() => {})
  await prisma.$disconnect().catch(() => {})
  await new Promise((resolve) => mockServer.close(resolve))
})

describe('Vision AI Helper (Water Inspection & Payment Proof OCR)', () => {
  test('describeWaterPhoto mengirim image_url dan mengembalikan status isWaterSample + deskripsi', async () => {
    capturedRequests = []
    nextVisionResponse = JSON.stringify({
      isWaterSample: true,
      description: 'Air tampak jernih tanpa endapan terlihat.',
    })

    const res = await describeWaterPhoto({
      base64DataUrl: 'data:image/jpeg;base64,dGVzdA==',
      ph: 7.2,
      tdsPpm: 50,
    })

    assert.equal(res.isWaterSample, true)
    assert.equal(res.description, 'Air tampak jernih tanpa endapan terlihat.')
    assert.equal(capturedRequests.length, 1)
    const content = capturedRequests[0].messages[0].content
    assert.equal(content[1].type, 'image_url')
    assert.equal(content[1].image_url.url, 'data:image/jpeg;base64,dGVzdA==')
  })

  test('describeWaterPhoto mendeteksi foto non-air (misal tangkapan layar rapat)', async () => {
    nextVisionResponse = JSON.stringify({
      isWaterSample: false,
      description: 'Foto menampilkan tangkapan layar rapat daring, bukan sampel air.',
    })

    const res = await describeWaterPhoto({
      base64DataUrl: 'data:image/jpeg;base64,dGVzdA==',
    })

    assert.equal(res.isWaterSample, false)
    assert.match(res.description, /bukan sampel air/i)
  })

  test('analyzePaymentProof menandai COCOK saat nominal struk sesuai tagihan', async () => {
    capturedRequests = []
    nextVisionResponse = JSON.stringify({
      isPaymentReceipt: true,
      detectedAmount: 17000,
      recipientName: 'RAFFA NAGOK',
      channel: 'GoPay QRIS',
      statusText: 'Berhasil',
      summary: 'Pembayaran QRIS berhasil ke RAFFA NAGOK.',
    })

    const res = await analyzePaymentProof({
      base64DataUrl: 'data:image/png;base64,dGVzdA==',
      expectedAmount: 17000,
      orderNumber: 'ORD-20261206-TEST01',
    })

    assert.equal(res.isPaymentReceipt, true)
    assert.equal(res.matchStatus, 'COCOK')
    assert.equal(res.detectedAmount, 17000)
    assert.match(res.noteText, /\[Vision AI · COCOK\]/)
    assert.match(res.noteText, /RAFFA NAGOK/)
  })

  test('analyzePaymentProof menandai NOMINAL_BEDA saat nominal transfer tidak sesuai', async () => {
    nextVisionResponse = JSON.stringify({
      isPaymentReceipt: true,
      detectedAmount: 10000,
      recipientName: 'RAFFA NAGOK',
      channel: 'BCA',
      statusText: 'Sukses',
      summary: 'Transfer BCA Rp 10.000.',
    })

    const res = await analyzePaymentProof({
      base64DataUrl: 'data:image/png;base64,dGVzdA==',
      expectedAmount: 17000,
      orderNumber: 'ORD-20261206-TEST02',
    })

    assert.equal(res.matchStatus, 'NOMINAL_BEDA')
    assert.match(res.noteText, /\[Vision AI · NOMINAL BEDA\]/)
  })

  test('analyzePaymentProof menandai BUKAN_STRUK saat gambar bukan bukti pembayaran', async () => {
    nextVisionResponse = JSON.stringify({
      isPaymentReceipt: false,
      detectedAmount: null,
      recipientName: null,
      channel: null,
      statusText: null,
      summary: 'Foto menampilkan pemandangan luar ruangan, bukan struk transfer.',
    })

    const res = await analyzePaymentProof({
      base64DataUrl: 'data:image/png;base64,dGVzdA==',
      expectedAmount: 17000,
      orderNumber: 'ORD-20261206-TEST03',
    })

    assert.equal(res.isPaymentReceipt, false)
    assert.equal(res.matchStatus, 'BUKAN_STRUK')
    assert.match(res.noteText, /\[Vision AI · BUKAN STRUK\]/)
  })
})
