import axios from 'axios'

import { env } from '../../config/env.js'
import { getQrisMerchantName } from '../qris.js'
import { formatRupiah } from './knowledge.js'
import { recordAiInteraction } from './history.js'
import { isAiEnabled } from './settings.js'

const VISION_FALLBACK_MODELS = [
  'particle-ai/particle-1:free',
  'google/gemma-4-26b-a4b-it:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'openrouter/auto',
]

function getVisionCandidateModels() {
  const configured = env.OPENROUTER_VISION_MODEL?.trim()
  const rawList = [configured, ...VISION_FALLBACK_MODELS].filter(Boolean)
  return [...new Set(rawList)]
}

function shouldSkipExternalVisionInTest() {
  return (
    env.NODE_ENV === 'test' &&
    /^https:\/\/openrouter\.ai/i.test(env.OPENROUTER_BASE_URL || '')
  )
}

async function callVisionModel({ prompt, base64DataUrl, maxTokens = 450, timeoutMs = 15000 }) {
  if (!isAiEnabled() || !base64DataUrl || shouldSkipExternalVisionInTest()) {
    return null
  }

  const baseUrl = env.OPENROUTER_BASE_URL.replace(/\/$/, '')
  const candidates = getVisionCandidateModels()

  for (const model of candidates) {
    try {
      const response = await axios.post(
        `${baseUrl}/chat/completions`,
        {
          model,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                { type: 'image_url', image_url: { url: base64DataUrl } },
              ],
            },
          ],
          max_tokens: maxTokens,
          temperature: 0.1,
          include_reasoning: false,
        },
        {
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
            ...(env.OPENROUTER_APP_URL?.trim() ? { 'HTTP-Referer': env.OPENROUTER_APP_URL.trim() } : {}),
            ...(env.OPENROUTER_APP_NAME?.trim() ? { 'X-Title': env.OPENROUTER_APP_NAME.trim() } : {}),
          },
          timeout: timeoutMs,
        },
      )

      const raw = response.data?.choices?.[0]?.message?.content
      const cleaned = typeof raw === 'string'
        ? raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
        : ''

      if (cleaned) {
        return {
          text: cleaned,
          model: response.data?.model || model,
        }
      }
    } catch (error) {
      console.warn(`[vision-ai] model ${model} gagal:`, error?.response?.status || error?.message)
    }
  }

  return null
}

function extractJsonObject(rawText) {
  const cleaned = String(rawText ?? '').trim()
  if (!cleaned) return null
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const target = fenced ? fenced[1].trim() : cleaned
  const firstBrace = target.indexOf('{')
  const lastBrace = target.lastIndexOf('}')
  if (firstBrace === -1 || lastBrace <= firstBrace) return null
  try {
    return JSON.parse(target.slice(firstBrace, lastBrace + 1))
  } catch {
    return null
  }
}

function normalizeAmount(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.round(value)
  }
  const digits = String(value ?? '').replace(/[^\d]/g, '')
  if (!digits) return null
  const parsed = Number.parseInt(digits, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

/**
 * Deskripsikan kondisi kejernihan/kotoran foto sampel air atau katrid filter,
 * sekaligus deteksi apakah foto benar-benar menampilkan sampel air/filter.
 */
export async function describeWaterPhoto({ base64DataUrl, ph = null, tdsPpm = null }) {
  const prompt = [
    'Anda asisten inspeksi visual depot air minum.',
    'Periksa apakah foto ini BENAR menampilkan sampel air minum (dalam gelas/wadah/galon) atau katrid filter air.',
    `Data alat ukur petugas: pH=${ph ?? 'tidak diukur'}, TDS=${tdsPpm ?? 'tidak diukur'} ppm (JANGAN mengklaim pH/TDS dari foto).`,
    'Kembalikan HANYA JSON valid tanpa teks tambahan:',
    '{',
    '  "isWaterSample": true/false,',
    '  "description": "1-2 kalimat bahasa Indonesia tentang kejernihan/kotoran atau alasan mengapa foto bukan sampel air"',
    '}',
  ].join('\n')

  const t0 = Date.now()
  const result = await callVisionModel({ prompt, base64DataUrl, maxTokens: 320, timeoutMs: 14000 })
  if (!result?.text) return null

  const parsed = extractJsonObject(result.text)
  if (parsed && typeof parsed === 'object' && typeof parsed.description === 'string') {
    const description = parsed.description.trim().slice(0, 500)
    if (!description) return null
    await recordAiInteraction({
      channel: 'VISION_WATER',
      userMessage: `Inspeksi visual sampel air (pH=${ph ?? '-'}, TDS=${tdsPpm ?? '-'})`,
      assistantReply: `[isWaterSample=${Boolean(parsed.isWaterSample)}] ${description}`,
      model: result.model,
      engine: 'openrouter_vision',
      latencyMs: Date.now() - t0,
      status: 'ANSWERED',
    })
    return {
      isWaterSample: Boolean(parsed.isWaterSample),
      description,
      model: result.model,
    }
  }

  const text = result.text.trim().slice(0, 500)
  const looksNonWater =
    /\b(bukan\s+(?:sampel\s+)?air|rapat\s+daring|tangkapan\s+layar|screenshot|selfie|wajah|orang|dokumen|struk)\b/i.test(
      text,
    )
  await recordAiInteraction({
    channel: 'VISION_WATER',
    userMessage: `Inspeksi visual sampel air (pH=${ph ?? '-'}, TDS=${tdsPpm ?? '-'})`,
    assistantReply: text,
    model: result.model,
    engine: 'openrouter_vision',
    latencyMs: Date.now() - t0,
    status: 'ANSWERED',
  })
  return {
    isWaterSample: !looksNonWater,
    description: text,
    model: result.model,
  }
}

/**
 * Baca foto bukti pembayaran (QRIS / transfer bank / e-wallet) menggunakan Vision AI
 * untuk membantu staff mencocokkan nominal & penerima sebelum verifikasi manual.
 */
export async function analyzePaymentProof({
  base64DataUrl,
  expectedAmount = null,
  orderNumber = null,
  expectedRecipient = null,
}) {
  const targetRecipient = expectedRecipient || (await getQrisMerchantName())
  const prompt = [
    'Anda adalah asisten OCR verifikasi pembayaran untuk Depot Air Minum Tirta Mandiri.',
    'Periksa gambar yang diunggah pelanggan dan ekstrak data struk/bukti transfer/QRIS jika ada.',
    'Kembalikan HANYA objek JSON valid tanpa teks tambahan dengan format persis:',
    '{',
    '  "isPaymentReceipt": true/false,',
    '  "detectedAmount": angka_rupiah_integer_atau_null,',
    '  "recipientName": "nama penerima/merchant atau null",',
    '  "channel": "nama bank atau e-wallet (mis. GoPay, BCA, BRI, DANA, QRIS) atau null",',
    '  "statusText": "status transaksi di struk (mis. Berhasil / Sukses / Pending) atau null",',
    '  "summary": "ringkasan 1 kalimat singkat bahasa Indonesia"',
    '}',
  ].join('\n')

  const t0 = Date.now()
  const result = await callVisionModel({ prompt, base64DataUrl, maxTokens: 450, timeoutMs: 16000 })
  if (!result?.text) return null

  const parsed = extractJsonObject(result.text)
  if (!parsed || typeof parsed !== 'object') {
    const noteText = `[Vision AI] ${result.text.replace(/\s+/g, ' ').slice(0, 220)}`
    await recordAiInteraction({
      channel: 'VISION_OCR',
      userMessage: `OCR bukti pembayaran${orderNumber ? ` (${orderNumber})` : ''}`,
      assistantReply: noteText,
      model: result.model,
      engine: 'openrouter_vision',
      latencyMs: Date.now() - t0,
      status: 'ANSWERED',
    })
    return {
      isPaymentReceipt: true,
      matchStatus: 'PERLU_CEK',
      detectedAmount: null,
      recipientName: null,
      channel: null,
      statusText: null,
      model: result.model,
      noteText,
    }
  }

  const isReceipt = Boolean(parsed.isPaymentReceipt)
  const detectedAmount = normalizeAmount(parsed.detectedAmount)
  const recipientName = parsed.recipientName ? String(parsed.recipientName).trim().slice(0, 80) : null
  const channel = parsed.channel ? String(parsed.channel).trim().slice(0, 50) : null
  const statusText = parsed.statusText ? String(parsed.statusText).trim().slice(0, 40) : null
  const summary = parsed.summary ? String(parsed.summary).trim().slice(0, 140) : null

  let matchStatus = 'PERLU_CEK'
  if (!isReceipt) {
    matchStatus = 'BUKAN_STRUK'
  } else if (expectedAmount !== null && expectedAmount !== undefined && detectedAmount !== null) {
    matchStatus = Math.abs(detectedAmount - Number(expectedAmount)) <= 500 ? 'COCOK' : 'NOMINAL_BEDA'
  }

  const parts = []
  parts.push(
    matchStatus === 'COCOK'
      ? '[Vision AI · COCOK]'
      : matchStatus === 'NOMINAL_BEDA'
        ? '[Vision AI · NOMINAL BEDA]'
        : matchStatus === 'BUKAN_STRUK'
          ? '[Vision AI · BUKAN STRUK]'
          : '[Vision AI · PERLU CEK]',
  )

  if (!isReceipt) {
    parts.push(summary || 'Gambar tidak tampak seperti bukti transfer atau QRIS.')
  } else {
    if (detectedAmount !== null) {
      const targetStr = expectedAmount ? ` (tagihan ${formatRupiah(expectedAmount)})` : ''
      parts.push(`Nominal terbaca ${formatRupiah(detectedAmount)}${targetStr}`)
    } else {
      parts.push('Nominal transfer belum terbaca jelas')
    }
    if (recipientName) {
      const upperRecipient = recipientName.toUpperCase()
      const upperExpected = String(targetRecipient ?? '').trim().toUpperCase()
      const firstToken = upperExpected.split(/\s+/)[0] || ''
      const recipientMatched =
        Boolean(upperExpected) &&
        (upperRecipient.includes(upperExpected) ||
          (firstToken.length >= 3 && upperRecipient.includes(firstToken)))
      parts.push(`Penerima: ${recipientName}${recipientMatched ? ' ✓' : ''}`)
    }
    if (channel) parts.push(`Via: ${channel}`)
    if (statusText) parts.push(`Status struk: ${statusText}`)
    if (detectedAmount === null && summary) parts.push(summary)
  }

  if (orderNumber && matchStatus === 'NOMINAL_BEDA') {
    parts.push(`Mohon cek manual untuk ${orderNumber}`)
  }

  const noteText = parts.join(' · ').slice(0, 290)
  await recordAiInteraction({
    channel: 'VISION_OCR',
    userMessage: `OCR bukti pembayaran${orderNumber ? ` (${orderNumber})` : ''}`,
    assistantReply: noteText,
    model: result.model,
    engine: 'openrouter_vision',
    latencyMs: Date.now() - t0,
    status: 'ANSWERED',
  })

  return {
    isPaymentReceipt: isReceipt,
    matchStatus,
    detectedAmount,
    recipientName,
    channel,
    statusText,
    model: result.model,
    noteText,
  }
}

/**
 * Membaca foto catatan transaksi (buku kas, kertas nota, daftar ketikan/tulisan
 * tangan) dan mengekstrak satu atau beberapa entri transaksi terstruktur.
 */
export async function parseTransactionNotePhoto({ base64DataUrl, products = [] }) {
  if (!base64DataUrl) return null

  const catalogLines = (Array.isArray(products) ? products : [])
    .filter((p) => p && p.isActive !== false)
    .map((p) => `- id: "${p.id}" | nama: "${p.name}" | harga: ${p.price}`)
    .join('\n')

  const prompt = [
    'Kamu adalah asisten kasir depot air minum isi ulang (Tirta Mandiri).',
    'Bacalah foto catatan penjualan / transaksi ini (bisa tulisan tangan di buku catatan, struk catatan, atau daftar chat).',
    'Daftar produk resmi depot saat ini:',
    catalogLines || '- Galon 19 Liter\n- Galon 6 Liter',
    '',
    'Tugasmu mengekstrak SETIAP baris/catatan pelanggan yang ada di gambar menjadi array JSON.',
    'Perhatian penting:',
    '- Jangan tertukar antara ukuran liter ("6 liter", "19 liter", "6L", "19L") dengan jumlah beli (quantity). Contoh: "Pak rohman beli galon 6 liter" berarti product "Galon 6 Liter" dengan quantity 1.',
    '- Jika ada kata "belum lunas", "belum bayar", "utang", "kasbon", "pending", "dp", set isSettled: false. Jika tertulis lunas/dibayar atau catatan penjualan selesai tanpa tanda utang, set isSettled: true.',
    '- Jika ada keterangan antar / alamat pengantaran, set fulfillmentType: "DELIVERY" dan isi address. Jika tidak ada, set "PICKUP".',
    '- Jika tertulis transfer/QRIS/non-tunai/e-wallet, set paymentMethod: "NON_TUNAI". Selain itu set "TUNAI".',
    '',
    'Balas HANYA JSON murni tanpa markdown atau penjelasan lain dengan format:',
    '{"isReadableNote":boolean,"rawTranscript":"teks ringkasan tiap baris dipisah \\n","entries":[{"customerName":"string atau null","customerPhone":"string atau null","items":[{"productId":"id produk dari daftar di atas atau null","productName":"nama produk terbaca","quantity":1}],"fulfillmentType":"PICKUP atau DELIVERY","address":"string atau null","paymentMethod":"TUNAI atau NON_TUNAI","isSettled":true,"notes":"catatan tambahan atau null","rawLine":"bunyi baris aslinya"}]}',
  ].join('\n')

  const t0 = Date.now()
  const result = await callVisionModel({
    prompt,
    base64DataUrl,
    maxTokens: 1200,
    timeoutMs: 25000,
  })
  if (!result) return null

  const parsed = extractJsonObject(result.text)
  const rawEntries = Array.isArray(parsed?.entries) ? parsed.entries : []
  const rawTranscript =
    typeof parsed?.rawTranscript === 'string' && parsed.rawTranscript.trim()
      ? parsed.rawTranscript.trim()
      : result.text.trim()

  await recordAiInteraction({
    channel: 'VISION_NOTE',
    userMessage: 'Scan foto catatan transaksi',
    assistantReply: `Terbaca ${rawEntries.length} entri catatan transaksi (${rawTranscript.slice(0, 120)})`.slice(0, 290),
    model: result.model,
    engine: 'openrouter_vision',
    latencyMs: Date.now() - t0,
    status: 'ANSWERED',
  })

  return {
    isReadableNote: parsed ? parsed.isReadableNote !== false : Boolean(rawTranscript),
    rawTranscript,
    rawEntries,
    model: result.model,
  }
}
