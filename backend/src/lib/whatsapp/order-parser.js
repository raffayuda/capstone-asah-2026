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

export function normalizePhoneNumber(value) {
  const digits = String(value ?? '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('0')) return `62${digits.slice(1)}`
  if (digits.startsWith('62')) return digits
  if (digits.startsWith('8')) return `62${digits}`
  return digits
}

export function extractPhoneFromText(text) {
  const matches = String(text ?? '').match(/(?:\+?62|0)8[\d\s\-]{7,15}/g) || []
  for (const raw of matches) {
    const normalized = normalizePhoneNumber(raw)
    if (normalized.startsWith('628') && normalized.length >= 10 && normalized.length <= 15) {
      return normalized
    }
  }
  return null
}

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
  if (/\b(transfer|non\s?tunai|tf|qris|e\s?wallet|ovo|dana|gopay|spay|shopeepay|bank|m\s?banking)\b/i.test(text) || /qris/i.test(text)) {
    return 'NON_TUNAI'
  }
  if (/\b(tunai|cash|cod|bayar di tempat|bayar ditempat|bayar langsung|pas sampai|saat sampai)\b/i.test(text)) {
    return 'TUNAI'
  }
  return null
}

function cleanAddressValue(rawValue) {
  let clean = String(rawValue ?? '')
    .replace(/^(?:diantar|antar|dikirim|kirim|delivery)\b[\s:,\-]*/i, '')
    .replace(/^\(\s*(.+?)\s*\)$/, '$1')
    .replace(/^(?:alamat(?:nya)?|ke\s+rumah|nya|di|ke)\s*[:\-]?\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()

  // Jika baris berisi instruksi ambil di depot tanpa nama jalan/rumah, bukan alamat antar.
  const looksLikePickupOnly =
    /\b(ambil|diambil|pickup|pick\s?up|ke\s+depot|datang\s+langsung)\b/i.test(clean) &&
    !/\b(jl|jalan|gg|gang|rt|rw|no\.?|blok|perum|komplek|kec|kel|kp|rumah)\b/i.test(clean)
  if (looksLikePickupOnly) return null

  return clean.length >= 5 ? clean.slice(0, 300) : null
}

function extractAddress(message) {
  const raw = String(message ?? '')
  const listMatch = raw.match(/(?:^|\n)\s*3\s*[\.\):\-]\s*([^\n\r]+)/i)
  if (listMatch) {
    const cleaned = cleanAddressValue(listMatch[1])
    if (cleaned) return cleaned
  }

  const match = raw.match(
    /(?:alamat(?:nya)?|antar ke|kirim ke|dikirim ke|diantar ke|antar ke rumah)\s*[:\-]?\s*([^\n\r]+)/i,
  )
  if (!match) return null

  return cleanAddressValue(match[1])
}

function extractCustomerName(message) {
  const text = String(message ?? '').trim()
  const patterns = [
    /(?:^|\n)\s*1\s*[\.\):\-]\s*([a-zA-Z '.]{2,40})/i,
    /\b(?:atas\s+nama|a\/n|nama\s+pemesan|nama\s+saya|nama)\s*[:\-]?\s*([a-zA-Z '.]{2,40})/i,
    /^(?:saya\s+)?([a-zA-Z '.]{2,30})\s*,\s*(?:alamat|jl|jalan|antar|ambil)/i,
  ]
  for (const pattern of patterns) {
    const match = text.match(pattern)
    if (match) {
      let name = match[1].replace(/\s+/g, ' ').trim()
      const cutMatch = name.match(
        /^(.*?)(?:\s*[,;]|\s+\b(?:alamat|jl|jalan|antar|kirim|pesan|beli|nohp|no\s*hp|nomor\s*(?:hp|wa|telepon)|hp|telepon|telp|wa)\b)/i,
      )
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

function resolveSizeCandidates(candidates) {
  if (!candidates || candidates.length === 0) return { product: null, ambiguous: [] }
  const sorted = [...candidates].sort(
    (a, b) => Number(String(a.id).startsWith('test-')) - Number(String(b.id).startsWith('test-')),
  )
  const uniqueByName = new Map()
  for (const product of sorted) {
    const key = `${normalize(product.name)}|${product.price ?? ''}`
    if (!uniqueByName.has(key)) {
      uniqueByName.set(key, product)
    }
  }
  const unique = [...uniqueByName.values()]
  if (unique.length === 1) return { product: unique[0], ambiguous: [] }
  return { product: null, ambiguous: unique }
}

/** Cek apakah data pesanan sudah cukup lengkap sebelum dibuat ke dashboard. */
export function isOrderReadyToCreate(draft, contactName = null) {
  if (!draft || !draft.items || draft.items.length === 0) return false

  const name = draft.customerName || contactName
  if (!name || name.trim().length < 2) return false

  const isDelivery = draft.fulfillmentType === 'DELIVERY' || Boolean(draft.address)
  const isPickup = draft.fulfillmentType === 'PICKUP'

  if (!isDelivery && !isPickup) return false
  if (isDelivery && (!draft.address || draft.address.trim().length < 5)) return false

  return true
}

export function hasPartialOrderData(draft) {
  if (!draft) return false
  return Boolean(
    draft.customerName ||
      draft.customerPhone ||
      (draft.items && draft.items.length > 0) ||
      draft.fulfillmentType ||
      draft.address ||
      draft.paymentMethod ||
      (draft.ambiguousProducts && draft.ambiguousProducts.length > 0),
  )
}

export function mergeOrderDrafts(baseDraft, newerDraft) {
  if (!baseDraft) return newerDraft
  if (!newerDraft) return baseDraft

  const fulfillmentType = newerDraft.fulfillmentType || baseDraft.fulfillmentType || (newerDraft.address || baseDraft.address ? 'DELIVERY' : null)
  const address = fulfillmentType === 'PICKUP' ? null : newerDraft.address || baseDraft.address
  const items = newerDraft.items?.length ? newerDraft.items : baseDraft.items || []
  const ambiguousProducts = items.length ? [] : newerDraft.ambiguousProducts?.length ? newerDraft.ambiguousProducts : baseDraft.ambiguousProducts || []

  return {
    customerName: newerDraft.customerName || baseDraft.customerName || null,
    customerPhone: newerDraft.customerPhone || baseDraft.customerPhone || null,
    items,
    ambiguousProducts,
    fulfillmentType,
    paymentMethod: newerDraft.paymentMethod || baseDraft.paymentMethod || null,
    address: address || null,
    notes: [baseDraft.notes, newerDraft.notes].filter(Boolean).join(' | ').slice(0, 500) || null,
  }
}

/**
 * @param {{ message: string, products: Array<{id:string,name:string,price:number}> }} input
 * @returns {{ customerName: string|null, customerPhone: string|null, items: Array, ambiguousProducts?: Array, fulfillmentType: string|null, paymentMethod: string|null, address: string|null, notes: string|null }}
 */
export function parseOrderDraft({ message, products }) {
  const text = normalize(message)
  const matched = []
  let ambiguousProducts = []
  const seenNormalizedNames = new Set()

  const sortedProducts = [...products].sort(
    (a, b) => Number(String(a.id).startsWith('test-')) - Number(String(b.id).startsWith('test-')),
  )

  // 1) Cocokkan nama produk secara utuh (hindari dobel bila nama produk identik).
  for (const product of sortedProducts) {
    const name = normalize(product.name)
    if (name && !seenNormalizedNames.has(name) && text.includes(name)) {
      seenNormalizedNames.add(name)
      matched.push({ product, quantity: findQuantity(text, name) })
    }
  }

  // 2) Bila belum ada, periksa pola list '2. [qty] [ukuran]' (mis. '2. 19L' atau '2. 2 galon 19')
  if (matched.length === 0) {
    const listLineMatch = String(message ?? '').match(/(?:^|\n)\s*2\s*[\.\):\-]\s*([^\n\r]+)/i)
    if (listLineMatch) {
      const line = listLineMatch[1].trim()
      const digits = line.match(/\d{1,3}/g)
      if (digits && digits.length >= 1) {
        let targetSize = digits.find((d) => d === '19' || d === '6') || digits[digits.length - 1]
        let qty = 1
        if (digits.length >= 2) {
          const qtyCandidate = digits.find((d) => d !== targetSize)
          if (qtyCandidate) qty = Number(qtyCandidate)
        } else {
          if (digits[0] !== '19' && digits[0] !== '6') {
            qty = Number(digits[0])
            targetSize = '19'
          }
        }
        const candidates = sortedProducts.filter((p) =>
          new RegExp(`\\b${targetSize}\\s*(?:liter|l)?\\b`, 'i').test(normalize(p.name)),
        )
        const resolved = resolveSizeCandidates(candidates)
        if (resolved.product) {
          matched.push({ product: resolved.product, quantity: clampQuantity(qty) || 1 })
        } else if (resolved.ambiguous.length > 1) {
          ambiguousProducts = resolved.ambiguous
        }
      }
    }
  }

  // 3) Bila belum ada, cocokkan berdasarkan ukuran jika ada kata 'liter' atau 'l'
  if (matched.length === 0) {
    const sizeMatch = text.match(/\b(\d{1,3})\s*(?:liter|l)\b/)
    if (sizeMatch) {
      const targetSize = sizeMatch[1]
      const candidates = sortedProducts.filter((product) => {
        const prodNormalized = normalize(product.name)
        return new RegExp(`\\b${targetSize}\\s*(?:liter|l)?\\b`).test(prodNormalized)
      })
      const resolved = resolveSizeCandidates(candidates)
      if (resolved.product) {
        matched.push({ product: resolved.product, quantity: findQuantity(text, sizeMatch[0]) })
      } else if (resolved.ambiguous.length > 1) {
        ambiguousProducts = resolved.ambiguous
      }
    }
  }

  // 4) Bila menyebut galon / isi ulang dengan kuantitas yang jelas (angka atau kata bilangan), default ke 19L
  if (matched.length === 0 && sortedProducts.length > 0) {
    const isQuestionOrInquiry = /\b(berapa|harga|brp|apakah|ada\s+yang|jam|tutup|buka|alamat|lokasi)\b/i.test(text)
    if (!isQuestionOrInquiry) {
      const numberWordsList = Object.keys(NUMBER_WORDS).join('|')
      const explicitQtyPattern = new RegExp(`(?:(\\d{1,3})|(${numberWordsList}))\\s*(?:buah|botol|galon|isi\\s?ulang)\\b`)
      const verbExplicitQtyPattern = new RegExp(`${QUANTITY_VERBS}\\s+(?:(?:yang|isi|buah|botol)\\s+)?(?:(\\d{1,3})|(${numberWordsList}))\\s+(?:galon|isi\\s?ulang)?\\b`)

      const match = text.match(explicitQtyPattern) || text.match(verbExplicitQtyPattern)
      if (match) {
        const rawDigits = match[1] ? Number(match[1]) : (match[2] ? NUMBER_WORDS[match[2]] : null)
        const qty = rawDigits ? clampQuantity(rawDigits) || 1 : 1
        const defaultProduct = sortedProducts.find((p) => /19\s*(?:liter|l)/i.test(p.name)) || sortedProducts[0]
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
    customerPhone: extractPhoneFromText(message),
    items,
    ambiguousProducts,
    fulfillmentType,
    paymentMethod: detectPaymentMethod(text),
    address,
    notes: String(message ?? '').replace(/\s+/g, ' ').trim().slice(0, 500) || null,
  }
}
