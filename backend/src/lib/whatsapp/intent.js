/**
 * Penentuan maksud pesan secara deterministik (rule based).
 *
 * Dipakai sebagai pelengkap layanan klasifikasi ML: bila layanan klasifikasi
 * tersedia dan cukup yakin, labelnya yang dipakai; jika tidak, aturan kata kunci
 * di sini yang menentukan. Dengan begitu bot WhatsApp tetap berfungsi tanpa
 * memanggil layanan Python maupun model generatif.
 */

const RULES = [
  {
    intent: 'keluhan',
    patterns: [
      /\bkomplain\b|\bcomplaint\b|\bkecewa\b/,
      /\bbelum\s+(?:sampai|datang|dikirim|diantar|diproses)\b/,
      /\b(?:telat|lambat|terlambat)\b/,
      /\b(?:bocor|pecah|rusak|kotor|keruh|bau|berlendir|payau)\b/,
      /\btidak\s+puas\b|\bkurang\s+puas\b/,
    ],
  },
  {
    intent: 'jam_operasional',
    patterns: [
      /\bjam\s+(?:buka|tutup|operasional|kerja|berap)\b/,
      /\bbuka\s*(?:jam|sampai|dari)\b/,
      /\b(?:tutup|tutupnya)\s*(?:jam|sampai|berap)\b/,
      /\b(?:masih\s+buka|sudah\s+buka|belum\s+buka)\b/,
      /\bhari\s+(?:minggu|sabtu|jumat|senin|selasa|rabu|kamis|libur)\b.*\bbuka\b/,
    ],
  },
  {
    intent: 'harga_produk',
    patterns: [
      /\bharga\b|\bhrga\b|\bharganya\b/,
      /\bberap(?:a|aan|akah)\s*(?:harga|rupiah|duit|biaya|tarif)?\b/,
      /\bbrp\b/,
      /\b(?:tarif|biaya|harga\s+per)\b/,
      /\bberapa\b.*\bgalon\b/,
    ],
  },
  {
    intent: 'informasi_umum',
    patterns: [
      /\balamat\b|\blokasi\b|\bdi\s?mana\b|\bdimana\b/,
      /\b(?:nomor|no\.?)\s*(?:hp|telepon|telp|wa|whatsapp)\b/,
      /\bkontak\b|\bhubungi\b/,
      /\binstagram\b|\bemail\b/,
      /\blayanan\b|\bproduk\b|\bmenjual\b|\bmenyediakan\b/,
      /\b(?:jam\s+)?(?:dekat|patokan|maps)\b/,
    ],
  },
  {
    intent: 'pemesanan',
    patterns: [
      /\b(?:saya\s+)?mau\s+(?:pesan|pesen|order|beli|ambil|minta|yang|isi\s?ulang|\d+|galon)\b/,
      /\b(?:pesan|pesen|order|beli)\b/,
      /\b(?:kirim|antar|diantar|dikirim)\b/,
      /\b(?:pilih|ambil)\s+(?:yang\s+)?(?:\d+|galon)/,
      /\b(?:saya\s+)?mau\s+yang\b/,
      /\b(?:yang|isi)\s+\d+\s*(?:liter|l)\b/,
      /\b\d+\s*(?:galon|liter|l)\b/,
      /\b(?:mau|pesan|pesen|order|beli|minta)\s+isi\s?ulang\b/,
      /\bisi\s?ulang\s+\d+/,
      /(?:^|\s)1\s*[\.\):\-].*?2\s*[\.\):\-]/s,
    ],
  },
]

/** Kembalikan maksud pesan berdasarkan kata kunci, atau null bila tidak yakin. */
export function detectIntentByRules(text) {
  const normalized = String(text ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
  if (!normalized) return null

  for (const rule of RULES) {
    if (rule.patterns.some((pattern) => pattern.test(normalized))) {
      return rule.intent
    }
  }

  return null
}

/**
 * Gabungkan hasil klasifikasi ML dengan aturan kata kunci.
 *
 * Prioritas: label spesifik dari model > aturan kata kunci > 'lainnya'.
 */
export function resolveIntent(text, classification) {
  const ruleIntent = detectIntentByRules(text)

  const modelLabel =
    classification?.available && !classification?.needsClarification
      ? classification.label
      : null

  if (modelLabel && modelLabel !== 'lainnya') return modelLabel

  if (ruleIntent) return ruleIntent

  if (classification?.available && classification.label && classification.label !== 'lainnya') {
    return classification.label
  }

  return 'lainnya'
}

export const INTENTS = [
  'harga_produk',
  'pemesanan',
  'jam_operasional',
  'keluhan',
  'informasi_umum',
  'lainnya',
]
