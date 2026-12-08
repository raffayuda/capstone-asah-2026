import { prisma } from '../prisma.js'
import { DEPOT_PROFILE_SELECT, normalizeQrisMerchantName } from '../qris.js'

/**
 * Knowledge base untuk chatbot: sumbernya HANYA data resmi yang tersimpan di
 * database depot (profil, layanan & harga, FAQ yang dipublikasikan).
 *
 * Retrieval di sini berbasis label + pencocokan kata kunci (deterministik),
 * bukan embedding vector store. Model tidak dibiarkan menebak: jika informasi
 * tidak ada pada konteks, prompt memintanya menjawab tidak tahu dan mengarahkan
 * ke petugas. Lihat README untuk catatan keterbatasan.
 */

const MAX_CONTEXT_CHARS = 3500
const MAX_FAQS = 4

const STOPWORDS = new Set([
  'yang', 'dan', 'atau', 'untuk', 'dengan', 'dari', 'pada', 'itu', 'ini', 'ada',
  'apa', 'apakah', 'berapa', 'saya', 'aku', 'kamu', 'kita', 'bisa', 'boleh',
  'mau', 'saja', 'sih', 'ya', 'kak', 'dong', 'di', 'ke', 'minta', 'tolong',
  'tidak', 'gak', 'ga', 'the', 'and', 'you', 'are', 'is',
])

const LABELS_WITH_PRODUCTS = new Set([
  'harga_produk',
  'pemesanan',
  'informasi_umum',
  'lainnya',
])

const rupiah = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
})

export function formatRupiah(value) {
  const amount = Number(value ?? 0)
  return rupiah.format(Number.isFinite(amount) ? amount : 0)
}

function tokenize(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 2 && !STOPWORDS.has(token))
}

export function formatOpeningHours(openingHours) {
  if (!openingHours || typeof openingHours !== 'object') return null

  const entries = Object.entries(openingHours).filter(([, hours]) => Boolean(hours))
  if (entries.length === 0) return null

  return entries.map(([day, hours]) => `${day}: ${hours}`).join('; ')
}

export async function loadKnowledgeBase() {
  const [profile, products, faqs, latestWaterCheck, customDocuments] = await Promise.all([
    prisma.depotProfile.findUnique({ where: { id: 'depot' }, select: DEPOT_PROFILE_SELECT }),
    prisma.product.findMany({
      where: { isActive: true },
      select: { id: true, name: true, description: true, price: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.faq.findMany({
      where: { isPublished: true },
      select: { id: true, question: true, answer: true },
      orderBy: { sortOrder: 'asc' },
    }),
    prisma.waterQualityCheck.findFirst({
      orderBy: { checkedAt: 'desc' },
      select: { id: true, checkedAt: true, riskStatus: true, ph: true, tdsPpm: true },
    }),
    prisma.aiCustomDocument?.findMany
      ? prisma.aiCustomDocument.findMany({
          where: { isActive: true },
          select: { id: true, title: true, fileName: true, content: true },
          orderBy: { createdAt: 'desc' },
        })
      : Promise.resolve([]),
  ])

  return { profile, products, faqs, latestWaterCheck, customDocuments }
}

function pickRelevantFaqs(message, faqs) {
  if (faqs.length === 0) return []

  const messageTokens = new Set(tokenize(message))

  return faqs
    .map((faq, index) => {
      const faqTokens = new Set(tokenize(`${faq.question} ${faq.answer}`))
      let score = 0
      for (const token of messageTokens) {
        if (faqTokens.has(token)) score += 1
      }
      return { faq, score, index }
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, MAX_FAQS)
    .map((row) => row.faq)
}

export function buildKnowledgeContext({ label, message, knowledge }) {
  const { profile, products, faqs, latestWaterCheck } = knowledge
  const sections = []
  const sources = []

  // --- Profil depot ---
  const profileLines = []
  if (profile?.name) profileLines.push(`Nama depot: ${profile.name}`)
  if (profile?.tagline) profileLines.push(`Tagline: ${profile.tagline}`)
  if (profile?.description) profileLines.push(`Deskripsi: ${profile.description}`)
  profileLines.push(`Alamat: ${profile?.address?.trim() || 'belum diisi pemilik depot'}`)
  profileLines.push(`Telepon: ${profile?.phone?.trim() || 'belum diisi pemilik depot'}`)
  profileLines.push(`WhatsApp: ${profile?.whatsapp?.trim() || 'belum diisi pemilik depot'}`)
  profileLines.push(`Email: ${profile?.email?.trim() || 'belum diisi pemilik depot'}`)
  profileLines.push(`Instagram: ${profile?.instagram?.trim() || 'belum diisi pemilik depot'}`)
  profileLines.push(`QRIS Non-Tunai: A/N ${normalizeQrisMerchantName(profile?.qrisMerchantName)}`)
  sections.push(`PROFIL DEPOT\n${profileLines.join('\n')}`)
  sources.push('profil depot')

  // --- Jam operasional ---
  const hours = formatOpeningHours(profile?.openingHours)
  sections.push(
    `JAM OPERASIONAL\n${hours || 'belum diisi pemilik depot; arahkan pelanggan menghubungi kontak depot'}`,
  )
  sources.push('jam operasional')

  // --- Layanan & harga ---
  if (LABELS_WITH_PRODUCTS.has(label) || label === null) {
    if (products.length > 0) {
      const lines = products.map(
        (product) =>
          `- ${product.name}${product.description ? ` (${product.description})` : ''}: ${formatRupiah(product.price)}`,
      )
      sections.push(`LAYANAN & HARGA\n${lines.join('\n')}`)
      sources.push('layanan & harga')
    } else {
      sections.push('LAYANAN & HARGA\nbelum ada layanan aktif yang terdaftar')
      sources.push('layanan & harga')
    }
  }

  // --- FAQ relevan ---
  const relevantFaqs = pickRelevantFaqs(message, faqs)
  if (relevantFaqs.length > 0) {
    const lines = relevantFaqs.map((faq) => `- T: ${faq.question}\n  J: ${faq.answer}`)
    sections.push(`FAQ DEPOT\n${lines.join('\n')}`)
    sources.push('FAQ depot')
  }

  // --- Pemeriksaan kualitas air terakhir ---
  if (latestWaterCheck) {
    const checkedDate = new Date(latestWaterCheck.checkedAt).toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
    const metrics = [
      latestWaterCheck.ph !== null && latestWaterCheck.ph !== undefined
        ? `pH ${latestWaterCheck.ph}`
        : null,
      latestWaterCheck.tdsPpm !== null && latestWaterCheck.tdsPpm !== undefined
        ? `TDS ${latestWaterCheck.tdsPpm} ppm`
        : null,
    ]
      .filter(Boolean)
      .join(', ')
    sections.push(
      `PEMERIKSAAN KUALITAS AIR TERAKHIR\nTanggal: ${checkedDate}; Status: ${latestWaterCheck.riskStatus}${metrics ? `; Hasil ukur: ${metrics}` : ''}`,
    )
    sources.push('pemeriksaan kualitas air')
  }

  let text = sections.join('\n\n')
  if (text.length > MAX_CONTEXT_CHARS) {
    text = `${text.slice(0, MAX_CONTEXT_CHARS)}\n[...dipotong agar hemat token]`
  }

  return { text, sources }
}
