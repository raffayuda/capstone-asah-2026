/**
 * Ekstraksi draf pesanan dari pesan WhatsApp.
 *
 * Ini penguraian heuristik dan sengaja konservatif: lebih baik menghasilkan
 * draf yang kosong daripada data pesanan yang salah. Semua hasil hanya menjadi
 * DRAF yang wajib diperiksa staff sebelum dijadikan transaksi.
 */

const NUMBER_WORDS = {
  satu: 1,
  dua: 2,
  tiga: 3,
  empat: 4,
  lima: 5,
  enam: 6,
  tujuh: 7,
  delapan: 8,
  sembilan: 9,
  sepuluh: 10,
  sebelas: 11,
  selusin: 12,
  setengah: 1,
}

const QUANTITY_VERBS = '(?:pesan|pesen|order|beli|kirim|minta|butuh|tambah|ambil|mau|ingin)'
const MAX_QUANTITY = 999

function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function clampQuantity(value) {
  if (!Number.isFinite(value)) return null
  const rounded = Math.trunc(value)
  if (rounded < 1) return null
  return Math.min(rounded, MAX_QUANTITY)
}

/** Cari kuantitas tepat sebelum nama produk, lalu dari pola kata kerja. */
function findQuantity(text, anchor) {
  if (anchor) {
    const index = text.indexOf(anchor)
    if (index > 0) {
      const before = text.slice(Math.max(0, index - 16), index).trim()
      const digits = before.match(/(\d{1,3})\s*$/)
      if (digits) {
        const parsed = clampQuantity(Number(digits[1]))
        if (parsed) return parsed
      }
      const lastWord = before.split(' ').pop()
      if (lastWord && NUMBER_WORDS[lastWord]) {
        const parsed = clampQuantity(NUMBER_WORDS[lastWord])
        if (parsed) return parsed
      }
    }
  }

  const verbMatch = text.match(new RegExp(`${QUANTITY_VERBS}\\s+(\\d{1,3})\\b`))
  if (verbMatch) {
    const parsed = clampQuantity(Number(verbMatch[1]))
    if (parsed) return parsed
  }

  const verbWordMatch = text.match(
    new RegExp(`${QUANTITY_VERBS}\\s+(${Object.keys(NUMBER_WORDS).join('|')})\\b`),
  )
  if (verbWordMatch) {
    const parsed = clampQuantity(NUMBER_WORDS[verbWordMatch[1]])
    if (parsed) return parsed
  }

  return 1
}

function detectPaymentMethod(text) {
  if (/\b(transfer|non\s?tunai|tf|qris|e\s?wallet|ovo|dana|gopay|spay|shopeepay|bank|m\s?banking)\b/i.test(text)) {
    return 'NON_TUNAI'
  }
  if (/\b(tunai|cash|cod|bayar di tempat|bayar ditempat|bayar langsung|pas sampai|saat sampai)\b/i.test(text)) {
    return 'TUNAI'
  }
  return null
}

function extractAddress(message) {
  const match = String(message ?? '').match(
    /(?:alamat|antar ke|kirim ke|dikirim ke|diantar ke|antar ke rumah)\s*[:\-]?\s*(.+)/i,
  )
  if (!match) return null

  const value = match[1].replace(/\s+/g, ' ').trim()
  if (value.length < 5) return null
  return value.slice(0, 300)
}

function extractCustomerName(message) {
  const text = String(message ?? '').trim()
  const patterns = [
    /\b(?:atas\s+nama|a\/n|nama\s+pemesan|nama\s+saya|nama)\s*[:\-]?\s*([a-zA-Z\s'.]{2,40})/i,
    /^(?:saya\s+)?([a-zA-Z\s'.]{2,30})\s*,\s*(?:alamat|jl|jalan|antar|ambil)/i,
  ]
  for (const pattern of patterns) {
    const match = text.match(pattern)
    if (match) {
      let name = match[1].replace(/\s+/g, ' ').trim()
      const cutMatch = name.match(/^(.*?)(?:\s*[,;]|\s+\b(?:alamat|jl|jalan|antar|kirim|pesan|beli|nohp|no\s*hp|wa)\b)/i)
      if (cutMatch && cutMatch[1].trim()) {
        name = cutMatch[1].trim()
      }
      const ignored = ['galon', 'air', 'pesan', 'order', 'mau', 'isi', 'liter', 'transfer', 'tunai', 'antar', 'ambil']
      if (name.length >= 2 && !ignored.includes(name.toLowerCase())) {
        return name
      }
    }
  }
  return null
}

function detectFulfillmentType(text) {
  if (/\b(antar|diantar|kirim|dikirim|delivery|kirimkan|ke\s+rumah)\b/i.test(text)) {
    return 'DELIVERY'
  }
  if (/\b(ambil|diambil|pickup|pick\s?up|ambil\s+sendiri|ke\s+depot|datang\s+langsung)\b/i.test(text)) {
    return 'PICKUP'
  }
  return null
}

/**
 * @param {{ message: string, products: Array<{id:string,name:string,price:number}> }} input
 * @returns {{ customerName: string|null, items: Array, fulfillmentType: string|null, paymentMethod: string|null, address: string|null, notes: string|null }}
 */
export function parseOrderDraft({ message, products }) {
  const text = normalize(message)
  const matched = []

  // 1) Cocokkan nama produk secara utuh.
  for (const product of products) {
    const name = normalize(product.name)
    if (name && text.includes(name)) {
      matched.push({ product, quantity: findQuantity(text, name) })
    }
  }

  // 2) Bila belum ada, cocokkan berdasarkan ukuran (mis. "6 liter", "19 liter", "6L", "19L").
  if (matched.length === 0) {
    const sizeMatch = text.match(/\b(\d{1,3})\s*(?:liter|l)?\b/)
    if (sizeMatch) {
      const targetSize = sizeMatch[1]
      const candidates = products.filter((product) => {
        const prodNormalized = normalize(product.name)
        return new RegExp(`\\b${targetSize}\\s*(?:liter|l)?\\b`).test(prodNormalized)
      })
      if (candidates.length === 1) {
        matched.push({ product: candidates[0], quantity: findQuantity(text, sizeMatch[0]) })
      }
    }
  }

  // 3) Bila menyebut galon / isi ulang bersama kata pesan/beli/ambil/isi (tanpa menyebut liter), default ke produk 19L
  if (matched.length === 0 && products.length > 0) {
    const isQuestionOrInquiry = /\b(berapa|harga|brp|apakah|ada\s+yang|jam|tutup|buka|alamat|lokasi)\b/i.test(text)
    if (!isQuestionOrInquiry) {
      const gallonPattern = /\b(\d{1,3})\s*(?:galon|isi\s?ulang)\b/
      const verbGallonPattern = new RegExp(`${QUANTITY_VERBS}\\s+(?:(?:yang|isi|buah|botol)\\s+)?(?:(\\d{1,3})\\s+)?(?:galon|isi\\s?ulang)\\b`)
      const match = text.match(gallonPattern) || text.match(verbGallonPattern)
      if (match) {
        const defaultProduct = products.find((p) => /19\s*(?:liter|l)/i.test(p.name)) || products[0]
        const qty = match && match[1] ? clampQuantity(Number(match[1])) || 1 : findQuantity(text, null)
        matched.push({ product: defaultProduct, quantity: qty })
      }
    }
  }

  const items = matched.map((entry) => ({
    productId: entry.product.id,
    productName: entry.product.name,
    unitPrice: entry.product.price,
    quantity: entry.quantity,
  }))

  const address = extractAddress(message)
  const fulfillmentType = detectFulfillmentType(text) || (address ? 'DELIVERY' : null)

  return {
    customerName: extractCustomerName(message),
    items,
    fulfillmentType,
    paymentMethod: detectPaymentMethod(text),
    address,
    notes: String(message ?? '').replace(/\s+/g, ' ').trim().slice(0, 500) || null,
  }
}
