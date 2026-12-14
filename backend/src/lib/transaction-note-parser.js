/**
 * Pengurai catatan transaksi berbahasa Indonesia (untuk input teks cepat kasir
 * maupun normalisasi hasil OCR Vision AI).
 *
 * Dirancang agar:
 * - Tidak tertukar antara ukuran kemasan (mis. "6 liter", "19L") dengan kuantitas.
 * - Bisa mengurai 1 baris ("Pak rohman beli galon 6 liter") maupun catatan banyak baris.
 * - Mengabaikan produk nonaktif dan selalu memetakan ke katalog aktif.
 */

const NUMBER_WORDS = {
  satu: 1,
  sebuah: 1,
  sebiji: 1,
  segalon: 1,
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
}

const ORDER_VERBS = new Set([
  'beli',
  'membeli',
  'pesan',
  'pesen',
  'order',
  'ambil',
  'mengambil',
  'minta',
  'butuh',
  'mau',
  'ingin',
  'isi',
  'refill',
  'kirim',
  'dikirim',
  'antar',
  'diantar',
  'tambah',
  'bayar',
])

const IGNORED_NAME_WORDS = new Set([
  'galon',
  'air',
  'isi',
  'ulang',
  'liter',
  'ml',
  'tisu',
  'segel',
  'tutup',
  'botol',
  'buah',
  'pcs',
  'tunai',
  'non',
  'qris',
  'transfer',
  'lunas',
  'belum',
  'selesai',
  'antar',
  'diantar',
  'ambil',
  'pickup',
  'delivery',
  'alamat',
  'pesanan',
  'transaksi',
  'nota',
  'catatan',
  'halo',
  'hai',
  'tes',
  'test',
  'ok',
  'oke',
  'ya',
  ...ORDER_VERBS,
])

const MAX_QUANTITY = 999

function clampQuantity(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return null
  const rounded = Math.trunc(num)
  if (rounded < 1) return null
  return Math.min(rounded, MAX_QUANTITY)
}

export function normalizePhoneNumber(value) {
  const digits = String(value ?? '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('0')) return `62${digits.slice(1)}`
  if (digits.startsWith('62')) return digits
  if (digits.startsWith('8')) return `62${digits}`
  return digits
}

export function extractPhoneFromText(text) {
  const matches = String(text ?? '').match(/(?:\+?62|0)8[\d\s-]{7,15}/g) || []
  for (const raw of matches) {
    const normalized = normalizePhoneNumber(raw)
    if (normalized.startsWith('628') && normalized.length >= 9 && normalized.length <= 15) {
      return { phone: normalized, rawMatch: raw }
    }
  }
  return { phone: null, rawMatch: null }
}

function normalizeBasic(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function canonicalizeUnits(text) {
  return normalizeBasic(text)
    .replace(/\bgln\b/g, 'galon')
    .replace(/\bgalon(\d+)\b/g, 'galon $1')
    .replace(/\b(\d{1,4})\s*(?:ltr|liter|lt|l)\b/g, '$1 liter')
    .replace(/\b(\d{1,4})\s*ml\b/g, '$1 ml')
    .replace(/\s+/g, ' ')
    .trim()
}

function toSmartTitleCase(value) {
  const cleaned = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return null
  return cleaned
    .split(' ')
    .map((word) => {
      if (!word) return ''
      if (/[A-Z]/.test(word) && /[a-z]/.test(word)) return word
      if (word.length <= 2 && /^[A-Z]+$/.test(word)) return word
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    })
    .join(' ')
    .slice(0, 120)
}

function activeCatalogProducts(products = []) {
  const active = (Array.isArray(products) ? products : []).filter(
    (product) => product && product.isActive !== false && product.id && product.name,
  )
  return [...active].sort((a, b) => {
    const lenDiff = canonicalizeUnits(b.name).length - canonicalizeUnits(a.name).length
    if (lenDiff !== 0) return lenDiff
    return Number(String(a.id).startsWith('test-')) - Number(String(b.id).startsWith('test-'))
  })
}

function detectSettledState(text) {
  const raw = String(text ?? '')
  const unsettledPattern =
    /\b(?:belum\s+(?:lunas|bayar|dibayar|selesai|diantar|dikirim)|blm\s+(?:lunas|bayar|selesai)|belom\s+(?:lunas|bayar)|utang|hutang|ngutang|kasbon|tempo|cicil|dp|pending|keep|titip\s+dulu)\b/i
  if (unsettledPattern.test(raw)) {
    return { isSettled: false, explicit: true }
  }

  const settledPattern =
    /\b(?:sudah\s+(?:lunas|bayar|dibayar|selesai)|sdh\s+(?:lunas|bayar|selesai)|lunas|selesai|paid)\b/i
  if (settledPattern.test(raw)) {
    return { isSettled: true, explicit: true }
  }

  return { isSettled: true, explicit: false }
}

function detectPaymentMethod(text) {
  const raw = String(text ?? '')
  if (
    /\b(?:non[\s-]?tunai|transfer|tf|trf|qris|gopay|ovo|dana|sho?peepay|spay|bri|bca|mandiri|bni|brimo|e[\s-]?wallet|m[\s-]?banking)\b/i.test(
      raw,
    )
  ) {
    return 'NON_TUNAI'
  }
  if (/\b(?:tunai|cash|cod)\b/i.test(raw)) {
    return 'TUNAI'
  }
  return null
}

function cleanAddressCandidate(rawValue) {
  const clean = String(rawValue ?? '')
    .replace(/^(?:diantar|antar|dikirim|kirim|delivery)\b[\s:,-]*/i, '')
    .replace(/^\(\s*(.+?)\s*\)$/, '$1')
    .replace(/^(?:alamat(?:nya)?|ke\s+rumah|rumah|ke)\s*[:-]?\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()

  if (!clean || clean.length < 4) return null

  const looksPickupOnly =
    /\b(?:ambil|diambil|pickup|pick\s?up|depot|sendiri)\b/i.test(clean) &&
    !/\b(?:jl|jalan|gg|gang|rt|rw|no\.?|blok|perum|komplek|kp|desa|kec|kel|rumah|pasar|toko|warung|kos)\b/i.test(
      clean,
    )
  if (looksPickupOnly) return null

  const looksJustProductOrPayment =
    /^(?:galon|air|liter|tunai|cash|qris|transfer|lunas|belum|beli|pesan)\b/i.test(clean) &&
    !/\b(?:jl|jalan|gg|gang|rt|rw|blok|perum|komplek|kp|desa|kec|kel|pasar|toko|warung|kos)\b/i.test(
      clean,
    )
  if (looksJustProductOrPayment) return null

  return clean.slice(0, 300)
}

function extractAddressAndFulfillment(rawLine) {
  let working = String(rawLine ?? '')
  let address = null
  let fulfillmentType = null

  const addressClauseRegex =
    /(?:^|[\s,;|-])((?:alamat(?:\s+antar)?|antar(?:\s+ke)?|diantar(?:\s+ke)?|kirim(?:\s+ke)?|dikirim(?:\s+ke)?|delivery(?:\s+ke)?)\s*[:-]?\s*)(.+?)(?=(?:\s*(?:[,;|]|\b(?:non[\s-]?tunai|tunai|cash|cod|transfer|tf|trf|qris|gopay|ovo|dana|brimo|bca|bri|mandiri|bni|sudah\s+(?:lunas|bayar|selesai)|belum\s+(?:lunas|bayar|selesai)|blm\s+(?:lunas|bayar)|lunas|utang|hutang|ngutang|pending|no\.?\s*(?:hp|wa)|hp|wa|telp|rp\.?\s*\d)\b|$)))/i

  const match = working.match(addressClauseRegex)
  if (match) {
    const candidate = cleanAddressCandidate(match[2])
    if (candidate) {
      address = candidate
      fulfillmentType = 'DELIVERY'
      const fullMatched = `${match[1]}${match[2]}`
      working = working.replace(fullMatched, ' ')
    }
  }

  if (!fulfillmentType) {
    if (/\b(?:antar|diantar|kirim|dikirim|delivery|ke\s+rumah)\b/i.test(working)) {
      fulfillmentType = 'DELIVERY'
    } else if (
      /\b(?:ambil(?:\s+sendiri)?|diambil|pickup|pick\s?up|ke\s+depot|di\s+depot|datang\s+langsung)\b/i.test(
        working,
      )
    ) {
      fulfillmentType = 'PICKUP'
    }
  }

  working = working
    .replace(
      /\b(?:ambil\s+sendiri|di\s+depot|ke\s+depot|datang\s+langsung|ambil|diambil|pickup|pick\s?up|delivery|diantar|dikirim|antar|kirim)\b/gi,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim()

  return { address, fulfillmentType, cleanedText: working }
}

function stripNonItemMetadata(line) {
  let working = String(line ?? '').trim()

  // Hapus nomor urut baris di awal (mis. "1. Pak Rohman" atau "- Ibu Ani") tanpa menghapus "2 galon".
  working = working.replace(/^\s*(?:[-*•]+|\d{1,2}\s*[.):]|\d{1,2}\s*-\s+(?=[a-zA-Z]))\s*/i, '')

  // Hapus nomor HP terlebih dahulu agar tidak terdeteksi sebagai angka kuantitas.
  const { phone, rawMatch } = extractPhoneFromText(working)
  if (rawMatch) {
    working = working.replace(rawMatch, ' ')
  }
  working = working.replace(/\b(?:no\.?\s*(?:hp|wa|telp)|hp|wa|telepon|telp)\s*[:-]?\s*(?=\s|$)/gi, ' ')

  // Hapus nominal uang (Rp 8.000, @4000, 12rb, 12ribu, 12k) agar tidak menjadi kuantitas.
  working = working.replace(/(?:@\s*|rp\.?\s*)\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?\b/gi, ' ')
  working = working.replace(/\b\d{1,3}\s*(?:rb|ribu|k)\b/gi, ' ')
  working = working.replace(/\b\d{1,3}(?:\.\d{3})+\b/g, ' ')

  // Status lunas/belum lunas
  const settledInfo = detectSettledState(working)
  working = working
    .replace(
      /\b(?:belum\s+(?:lunas|bayar|dibayar|selesai|diantar|dikirim)|blm\s+(?:lunas|bayar|selesai)|belom\s+(?:lunas|bayar)|sudah\s+(?:lunas|bayar|dibayar|selesai)|sdh\s+(?:lunas|bayar|selesai)|utang|hutang|ngutang|kasbon|tempo|pending|lunas|selesai|paid)\b/gi,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim()

  // Metode pembayaran
  const paymentMethod = detectPaymentMethod(working)
  working = working
    .replace(
      /\b(?:non[\s-]?tunai|transfer|tf|trf|qris|gopay|ovo|dana|sho?peepay|spay|brimo|e[\s-]?wallet|m[\s-]?banking|tunai|cash|cod|bayar\s+via|via)\b/gi,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim()

  // Alamat & jenis penerimaan
  const { address, fulfillmentType, cleanedText } = extractAddressAndFulfillment(working)

  // Nama eksplisit ("nama: ...", "atas nama ...", "a/n ...")
  let explicitCustomerName = null
  const explicitMatch = cleanedText.match(
    /\b(?:atas\s+nama|a\/n|nama\s+pelanggan|nama\s+pemesan|nama)\s*[:-]?\s*([a-zA-Z0-9 '.]{2,45})/i,
  )
  let remaining = cleanedText
  if (explicitMatch) {
    const rawName = explicitMatch[1]
      .split(/\b(?:beli|pesan|pesen|order|ambil|galon|tisu|segel|\d+\s*(?:x|galon|liter|ltr|l|ml))\b/i)[0]
      .replace(/[,;\-:]+$/, '')
      .trim()
    if (rawName.length >= 2 && !IGNORED_NAME_WORDS.has(rawName.toLowerCase())) {
      explicitCustomerName = toSmartTitleCase(rawName)
      remaining = remaining.replace(explicitMatch[0], ' ').replace(/\s+/g, ' ').trim()
    }
  }

  return {
    phone,
    paymentMethod,
    fulfillmentType,
    address,
    settledInfo,
    explicitCustomerName,
    itemAndNameText: remaining,
  }
}

function maskRange(str, start, end) {
  return str.slice(0, start) + ' '.repeat(end - start) + str.slice(end)
}

function readAdjacentQuantity(canonText, matchStart, matchEnd) {
  const before = canonText.slice(Math.max(0, matchStart - 24), matchStart)
  const after = canonText.slice(matchEnd, Math.min(canonText.length, matchEnd + 16))

  // Cek "x3", "* 3", "3x" tepat sesudah nama produk dulu (mis. "Galon 6L x2")
  const afterMultiplier = after.match(/^\s*(?:x|\*)\s*(\d{1,3})\b/i)
  if (afterMultiplier) {
    const qty = clampQuantity(afterMultiplier[1])
    if (qty) {
      return {
        quantity: qty,
        spanStart: matchStart,
        spanEnd: matchEnd + afterMultiplier[0].length,
      }
    }
  }

  const afterUnitX = after.match(/^\s*(\d{1,3})\s*x\b/i)
  if (afterUnitX) {
    const qty = clampQuantity(afterUnitX[1])
    if (qty) {
      return {
        quantity: qty,
        spanStart: matchStart,
        spanEnd: matchEnd + afterUnitX[0].length,
      }
    }
  }

  // Cek angka atau kata bilangan tepat sebelum nama produk ("2 galon 6 liter", "2x galon 6 liter", "dua galon 6 liter")
  const beforeNumMatch = before.match(/(?:^|\s)(\d{1,3})\s*(?:x|\*)?\s*(?:bh|buah|pcs|galon|botol)?\s*$/i)
  if (beforeNumMatch) {
    const qty = clampQuantity(beforeNumMatch[1])
    if (qty) {
      const sliceBase = Math.max(0, matchStart - 24)
      const tokenOffset = beforeNumMatch[0].search(/\d/)
      return {
        quantity: qty,
        spanStart: sliceBase + beforeNumMatch.index + tokenOffset,
        spanEnd: matchEnd,
      }
    }
  }

  const wordList = Object.keys(NUMBER_WORDS).join('|')
  const beforeWordMatch = before.match(
    new RegExp(`(?:^|\\s)(${wordList})\\s*(?:bh|buah|pcs|galon|botol)?\\s*$`, 'i'),
  )
  if (beforeWordMatch) {
    const qty = NUMBER_WORDS[beforeWordMatch[1].toLowerCase()]
    if (qty) {
      const sliceBase = Math.max(0, matchStart - 24)
      const tokenOffset = beforeWordMatch[0].toLowerCase().indexOf(beforeWordMatch[1].toLowerCase())
      return {
        quantity: qty,
        spanStart: sliceBase + beforeWordMatch.index + tokenOffset,
        spanEnd: matchEnd,
      }
    }
  }

  // Fallback jika kuantitas ditulis tepat setelah nama produk tanpa "x" (mis. "tisu 2")
  const afterBareNum = after.match(/^\s+(\d{1,2})(?=\s*(?:$|[,+;]|dan\b))/i)
  if (afterBareNum) {
    const afterNextWord = after.slice(afterBareNum[0].length).trim()
    if (!/^(?:liter|ml|rb|ribu|k)\b/i.test(afterNextWord)) {
      const qty = clampQuantity(afterBareNum[1])
      if (qty) {
        return {
          quantity: qty,
          spanStart: matchStart,
          spanEnd: matchEnd + afterBareNum[0].length,
        }
      }
    }
  }

  return { quantity: 1, spanStart: matchStart, spanEnd: matchEnd }
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function addMergedItem(list, product, quantity, spanStart) {
  const existing = list.find((entry) => entry.product.id === product.id)
  if (existing) {
    existing.quantity = clampQuantity(existing.quantity + quantity) || existing.quantity
    existing.spanStart = Math.min(existing.spanStart, spanStart)
  } else {
    list.push({ product, quantity, spanStart })
  }
}

function extractItemsAndCustomerRemainder(itemAndNameText, activeProducts) {
  let working = canonicalizeUnits(itemAndNameText)
  const matched = []

  // Fase 1: Cocokkan nama produk katalog secara utuh (terpanjang lebih dulu)
  for (const product of activeProducts) {
    const prodCanon = canonicalizeUnits(product.name)
    if (!prodCanon) continue
    const regex = new RegExp(`\\b${escapeRegExp(prodCanon)}\\b`, 'g')
    let hit
    while ((hit = regex.exec(working)) !== null) {
      const matchStart = hit.index
      const matchEnd = hit.index + hit[0].length
      const { quantity, spanStart, spanEnd } = readAdjacentQuantity(working, matchStart, matchEnd)
      addMergedItem(matched, product, quantity, spanStart)
      working = maskRange(working, spanStart, spanEnd)
      regex.lastIndex = spanEnd
    }
  }

  // Fase 2: Cocokkan ukuran + unit ("6 liter", "galon 6 liter", "19 liter", "600 ml")
  const sizeUnitRegex = /\b(?:(?:galon|isi\s+ulang|air|botol)\s+)?(\d{1,4}\s+(?:liter|ml))\b/g
  let sizeHit
  while ((sizeHit = sizeUnitRegex.exec(working)) !== null) {
    const sizePhrase = sizeHit[1]
    const sizeNumber = sizePhrase.split(' ')[0]
    const unitWord = sizePhrase.split(' ')[1]
    const candidates = activeProducts.filter((product) => {
      const pCanon = canonicalizeUnits(product.name)
      return new RegExp(`\\b${escapeRegExp(sizeNumber)}\\s+${escapeRegExp(unitWord)}\\b`).test(pCanon)
    })

    if (candidates.length > 0) {
      const chosen =
        candidates.find((p) => {
          const hitWords = normalizeBasic(sizeHit[0]).split(' ')
          const pWords = normalizeBasic(p.name).split(' ')
          return hitWords.some((w) => w.length >= 3 && pWords.includes(w))
        }) || candidates[0]

      const { quantity, spanStart, spanEnd } = readAdjacentQuantity(
        working,
        sizeHit.index,
        sizeHit.index + sizeHit[0].length,
      )
      addMergedItem(matched, chosen, quantity, spanStart)
      working = maskRange(working, spanStart, spanEnd)
      sizeUnitRegex.lastIndex = spanEnd
    }
  }

  // Fase 3: Cocokkan produk berdasarkan kata kunci unik bila ukuran belum disebut (mis. "3 galon", "2 tisu", "galon kecil")
  const SMALL_WORDS = /\b(?:galon\s+kecil|galon\s+mini|kecil|mini)\b/
  const smallHit = working.match(SMALL_WORDS)
  if (smallHit) {
    const smallProduct = activeProducts.find((p) => /\b6\s*liter\b/i.test(canonicalizeUnits(p.name)))
    if (smallProduct) {
      const idx = smallHit.index
      const { quantity, spanStart, spanEnd } = readAdjacentQuantity(working, idx, idx + smallHit[0].length)
      addMergedItem(matched, smallProduct, quantity, spanStart)
      working = maskRange(working, spanStart, spanEnd)
    }
  }

  const keywordCounts = new Map()
  for (const product of activeProducts) {
    const tokens = canonicalizeUnits(product.name)
      .split(' ')
      .filter((t) => t.length >= 3 && !/^\d+$/.test(t) && !['isi', 'ulang', 'air', 'liter'].includes(t))
    for (const token of new Set(tokens)) {
      keywordCounts.set(token, (keywordCounts.get(token) || 0) + 1)
    }
  }

  for (const product of activeProducts) {
    const tokens = canonicalizeUnits(product.name)
      .split(' ')
      .filter((t) => t.length >= 3 && !/^\d+$/.test(t) && !['isi', 'ulang', 'air', 'liter'].includes(t))
    const uniqueToken = tokens.find((t) => keywordCounts.get(t) === 1)
    if (uniqueToken) {
      const tokenRegex = new RegExp(`\\b${escapeRegExp(uniqueToken)}\\b`, 'g')
      let hit
      while ((hit = tokenRegex.exec(working)) !== null) {
        const { quantity, spanStart, spanEnd } = readAdjacentQuantity(
          working,
          hit.index,
          hit.index + hit[0].length,
        )
        addMergedItem(matched, product, quantity, spanStart)
        working = maskRange(working, spanStart, spanEnd)
        tokenRegex.lastIndex = spanEnd
      }
    }
  }

  // Fallback generic "galon" -> produk 19 liter jika ukuran belum disebut
  const galonRegex = /\b(?:isi\s+ulang\s+galon|isi\s+ulang|galon)\b/g
  let galonHit
  while ((galonHit = galonRegex.exec(working)) !== null) {
    const defaultGalon =
      activeProducts.find((p) => /\b19\s+liter\b/.test(canonicalizeUnits(p.name))) ||
      activeProducts.find((p) => /\bgalon\b/.test(canonicalizeUnits(p.name)))
    if (defaultGalon) {
      const { quantity, spanStart, spanEnd } = readAdjacentQuantity(
        working,
        galonHit.index,
        galonHit.index + galonHit[0].length,
      )
      addMergedItem(matched, defaultGalon, quantity, spanStart)
      working = maskRange(working, spanStart, spanEnd)
      galonRegex.lastIndex = spanEnd
    }
  }

  matched.sort((a, b) => a.spanStart - b.spanStart)

  return {
    items: matched.map((entry) => ({
      productId: entry.product.id,
      productName: entry.product.name,
      unitPrice: entry.product.price,
      quantity: entry.quantity,
    })),
    earliestItemIndex: matched.length > 0 ? matched[0].spanStart : -1,
    residualCanon: working,
  }
}

function extractCustomerNameFromResidual(residualCanon, earliestItemIndex, hasItems) {
  const candidateSource =
    earliestItemIndex >= 0
      ? residualCanon.slice(0, earliestItemIndex)
      : residualCanon

  const cleanCandidate = (raw) => {
    const words = normalizeBasic(raw)
      .split(' ')
      .filter(Boolean)

    // Buang kata penghubung/kata kerja pesanan di ujung kanan ("pak rohman beli" -> "pak rohman")
    while (words.length > 0 && (ORDER_VERBS.has(words[words.length - 1]) || ['untuk', 'oleh', 'dan', 'yang', 'yg', 'nya', 'ke', 'di'].includes(words[words.length - 1]))) {
      words.pop()
    }
    // Buang kata kerja di awal jika seseorang menulis "beli pak rohman" / "pesan"
    while (words.length > 0 && (ORDER_VERBS.has(words[0]) || ['untuk', 'oleh', 'dan', 'yang', 'yg'].includes(words[0]))) {
      words.shift()
    }

    const filtered = words.filter((w) => !/^\d+$/.test(w))
    if (filtered.length === 0) return null
    if (filtered.length === 1 && IGNORED_NAME_WORDS.has(filtered[0])) return null
    if (filtered.every((w) => IGNORED_NAME_WORDS.has(w))) return null

    const joined = filtered.join(' ').trim()
    if (joined.length < 2) return null
    return toSmartTitleCase(joined)
  }

  const beforeName = cleanCandidate(candidateSource)
  if (beforeName) return beforeName

  // Hanya pakai sisa di belakang bila memang item ditemukan dan depan kosong ("2 galon 6L - Pak Rohman")
  if (hasItems && earliestItemIndex >= 0) {
    const afterName = cleanCandidate(residualCanon.slice(earliestItemIndex))
    if (afterName) return afterName
  }

  return null
}

/**
 * Mengurai satu baris catatan transaksi menjadi field terstruktur.
 */
export function parseTransactionNoteLine(line, products = []) {
  const rawLine = String(line ?? '').replace(/\s+/g, ' ').trim()
  const activeProducts = activeCatalogProducts(products)

  if (!rawLine) {
    return {
      rawLine: '',
      customerName: null,
      customerPhone: null,
      items: [],
      fulfillmentType: null,
      address: null,
      paymentMethod: null,
      isSettled: true,
      isSettledExplicit: false,
      notes: '',
      hasRecognizedData: false,
    }
  }

  const meta = stripNonItemMetadata(rawLine)
  const { items, earliestItemIndex, residualCanon } = extractItemsAndCustomerRemainder(
    meta.itemAndNameText,
    activeProducts,
  )

  const customerName =
    meta.explicitCustomerName ||
    extractCustomerNameFromResidual(residualCanon, earliestItemIndex, items.length > 0)

  const hasRecognizedData = Boolean(
    items.length > 0 ||
      meta.phone ||
      meta.address ||
      (customerName && (items.length > 0 || /\b(?:beli|pesan|order|pak|bu|ibu|bapak|mas|mbak|kak)\b/i.test(rawLine))),
  )

  return {
    rawLine,
    customerName,
    customerPhone: meta.phone,
    items,
    fulfillmentType: meta.fulfillmentType || (meta.address ? 'DELIVERY' : null),
    address: meta.address,
    paymentMethod: meta.paymentMethod,
    isSettled: meta.settledInfo.isSettled,
    isSettledExplicit: meta.settledInfo.explicit,
    notes: rawLine.slice(0, 500),
    hasRecognizedData,
  }
}

/**
 * Mengurai teks 1 baris atau banyak baris menjadi daftar entri transaksi siap pakai.
 */
export function parseTransactionNoteLines(text, products = []) {
  const lines = String(text ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  const entries = []
  for (const line of lines) {
    const parsed = parseTransactionNoteLine(line, products)
    if (parsed.hasRecognizedData || parsed.items.length > 0 || parsed.customerName) {
      entries.push({
        customerName: parsed.customerName || '',
        customerPhone: parsed.customerPhone || '',
        fulfillmentType: parsed.fulfillmentType || 'PICKUP',
        address: parsed.address || '',
        paymentMethod: parsed.paymentMethod || 'TUNAI',
        isSettled: parsed.isSettled,
        items: parsed.items,
        notes: parsed.notes,
        rawLine: parsed.rawLine,
      })
    }
  }

  return entries
}

function matchProductByNameOrId(rawItem, activeProducts) {
  if (!rawItem) return null
  if (rawItem.productId) {
    const exactId = activeProducts.find((p) => p.id === rawItem.productId)
    if (exactId) return exactId
  }

  const label = canonicalizeUnits(rawItem.productName || rawItem.name || '')
  if (!label) return null

  const exactName = activeProducts.find((p) => canonicalizeUnits(p.name) === label)
  if (exactName) return exactName

  const containsName = activeProducts.find(
    (p) => label.includes(canonicalizeUnits(p.name)) || canonicalizeUnits(p.name).includes(label),
  )
  if (containsName) return containsName

  const parsedFromLabel = parseTransactionNoteLine(rawItem.productName || rawItem.name || '', activeProducts)
  return parsedFromLabel.items[0]?.productId
    ? activeProducts.find((p) => p.id === parsedFromLabel.items[0].productId) ?? null
    : null
}

/**
 * Menormalkan daftar entri dari hasil OCR Vision AI agar selalu terikat pada
 * produk katalog aktif dan format valid sistem.
 */
export function normalizeVisionNoteEntries(rawEntries, products = []) {
  const activeProducts = activeCatalogProducts(products)
  const results = []

  for (const raw of Array.isArray(rawEntries) ? rawEntries : []) {
    if (!raw || typeof raw !== 'object') continue
    const fallback = raw.rawLine ? parseTransactionNoteLine(raw.rawLine, activeProducts) : null

    const mergedItems = []
    for (const item of Array.isArray(raw.items) ? raw.items : []) {
      const product = matchProductByNameOrId(item, activeProducts)
      if (!product) continue
      const qty = clampQuantity(item.quantity ?? item.qty ?? 1) || 1
      const existing = mergedItems.find((entry) => entry.productId === product.id)
      if (existing) {
        existing.quantity = clampQuantity(existing.quantity + qty) || existing.quantity
      } else {
        mergedItems.push({
          productId: product.id,
          productName: product.name,
          unitPrice: product.price,
          quantity: qty,
        })
      }
    }

    const finalItems = mergedItems.length > 0 ? mergedItems : fallback?.items || []
    const phone = normalizePhoneNumber(raw.customerPhone || fallback?.customerPhone || '')
    const validPhone = phone.length >= 9 && phone.length <= 15 ? phone : ''
    const address =
      (raw.address ? String(raw.address).trim().slice(0, 300) : '') || fallback?.address || ''
    const fulfillmentType =
      raw.fulfillmentType === 'DELIVERY' || raw.fulfillmentType === 'PICKUP'
        ? raw.fulfillmentType
        : address
          ? 'DELIVERY'
          : fallback?.fulfillmentType || 'PICKUP'
    const paymentMethod =
      raw.paymentMethod === 'NON_TUNAI' || raw.paymentMethod === 'TUNAI'
        ? raw.paymentMethod
        : fallback?.paymentMethod || 'TUNAI'
    const isSettled =
      typeof raw.isSettled === 'boolean'
        ? raw.isSettled
        : fallback
          ? fallback.isSettled
          : true
    const customerName =
      (raw.customerName ? toSmartTitleCase(raw.customerName) : null) ||
      fallback?.customerName ||
      ''
    const notes =
      (raw.notes ? String(raw.notes).trim().slice(0, 500) : '') ||
      (raw.rawLine ? String(raw.rawLine).trim().slice(0, 500) : '')

    if (finalItems.length > 0 || customerName || notes) {
      results.push({
        customerName,
        customerPhone: validPhone,
        fulfillmentType,
        address: fulfillmentType === 'DELIVERY' ? address : '',
        paymentMethod,
        isSettled,
        items: finalItems,
        notes,
        rawLine: raw.rawLine ? String(raw.rawLine).trim() : '',
      })
    }
  }

  return results
}
