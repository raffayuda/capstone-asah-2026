export const ROLES = {
  OWNER: 'OWNER',
  STAFF: 'STAFF',
}

export const ROLE_LABEL = {
  OWNER: 'Pemilik Depot',
  STAFF: 'Petugas / Kasir',
}

export const PAYMENT_METHODS = [
  { value: 'TUNAI', label: 'Tunai' },
  { value: 'NON_TUNAI', label: 'Non-Tunai' },
]

export const TRANSACTION_STATUSES = [
  { value: 'SELESAI', label: 'Selesai' },
  { value: 'DIBATALKAN', label: 'Dibatalkan' },
]

export const VERIFICATION_STATUSES = [
  { value: 'UNVERIFIED', label: 'Belum diverifikasi' },
  { value: 'VERIFIED', label: 'Terverifikasi' },
  { value: 'REJECTED', label: 'Ditolak' },
]

export const ORDER_STATUSES = [
  { value: 'BARU', label: 'Baru' },
  { value: 'DIKONFIRMASI', label: 'Dikonfirmasi' },
  { value: 'DIPROSES', label: 'Diproses' },
  { value: 'SELESAI', label: 'Selesai' },
  { value: 'DIBATALKAN', label: 'Dibatalkan' },
]

export const PAYMENT_STATUSES = [
  { value: 'BELUM_BAYAR', label: 'Belum dibayar' },
  { value: 'MENUNGGU_PEMBAYARAN', label: 'Menunggu pembayaran' },
  { value: 'MENUNGGU_VERIFIKASI', label: 'Menunggu verifikasi' },
  { value: 'LUNAS', label: 'Lunas' },
]

export const FULFILLMENT_TYPES = [
  { value: 'PICKUP', label: 'Ambil di depot' },
  { value: 'DELIVERY', label: 'Diantar' },
]

export const ORDER_SOURCES = [
  { value: 'WEB', label: 'Web' },
  { value: 'WHATSAPP', label: 'WhatsApp' },
  { value: 'TELEGRAM', label: 'Telegram' },
  { value: 'MANUAL', label: 'Manual' },
  { value: 'LANGGANAN', label: 'Langganan' },
]

export const WATER_FILTER_TYPES = [
  { value: 'RO_MEMBRANE', label: 'Membran RO' },
  { value: 'CARBON', label: 'Karbon Aktif' },
  { value: 'SEDIMENT', label: 'Sedimen' },
  { value: 'UV_LAMP', label: 'Lampu UV' },
]

export const SUBSCRIPTION_INTERVALS = [
  { value: 7, label: 'Setiap 7 hari' },
  { value: 14, label: 'Setiap 14 hari' },
  { value: 30, label: 'Setiap 30 hari' },
]

export const REPORT_PRESETS = [
  { value: 'today', label: 'Hari ini' },
  { value: '7days', label: '7 hari terakhir' },
  { value: '30days', label: '30 hari terakhir' },
  { value: 'month', label: 'Bulan berjalan' },
  { value: 'all', label: 'Semua data' },
  { value: 'custom', label: 'Rentang tanggal' },
]

export const OPENING_HOURS_DAYS = [
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
  'Minggu',
]

export const MAX_PAYMENT_PROOF_SIZE = 5 * 1024 * 1024
export const ACCEPTED_PAYMENT_PROOF_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
]

export function paymentMethodLabel(value) {
  return PAYMENT_METHODS.find((item) => item.value === value)?.label ?? value
}

export function transactionStatusLabel(value) {
  return (
    TRANSACTION_STATUSES.find((item) => item.value === value)?.label ?? value
  )
}

export function verificationStatusLabel(value) {
  if (!value) return 'Tidak ada bukti'
  return (
    VERIFICATION_STATUSES.find((item) => item.value === value)?.label ?? value
  )
}

export function orderStatusLabel(value) {
  return ORDER_STATUSES.find((item) => item.value === value)?.label ?? value
}

export function paymentStatusLabel(value) {
  return PAYMENT_STATUSES.find((item) => item.value === value)?.label ?? value
}

export function fulfillmentLabel(value) {
  return FULFILLMENT_TYPES.find((item) => item.value === value)?.label ?? value
}

export function orderSourceLabel(value) {
  return ORDER_SOURCES.find((item) => item.value === value)?.label ?? value
}

/**
 * Klasifikasikan catatan hasil pemindaian Vision AI pada bukti transfer order
 * agar seluruh tampilan dashboard maupun web pelanggan konsisten memberi peringatan.
 */
export function getProofVisionWarning(proof) {
  const note = String(proof?.note ?? '').trim()
  if (!note) return null

  if (/BUKAN STRUK/i.test(note)) {
    return {
      kind: 'BUKAN_STRUK',
      variant: 'destructive',
      shortLabel: 'Bukti bukan struk pembayaran',
      title: 'Bukti pembayaran tidak sesuai (Bukan Struk)',
      note,
    }
  }

  if (/NOMINAL BEDA/i.test(note)) {
    return {
      kind: 'NOMINAL_BEDA',
      variant: 'warning',
      shortLabel: 'Nominal bukti berbeda dari tagihan',
      title: 'Nominal pada bukti transfer tidak sesuai tagihan',
      note,
    }
  }

  if (/COCOK/i.test(note)) {
    return {
      kind: 'COCOK',
      variant: 'success',
      shortLabel: 'Nominal struk cocok',
      title: 'Hasil Vision AI: Nominal cocok',
      note,
    }
  }

  return null
}