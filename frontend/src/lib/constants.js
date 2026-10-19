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

export const REPORT_PRESETS = [
  { value: 'today', label: 'Hari ini' },
  { value: '7days', label: '7 hari terakhir' },
  { value: 'month', label: 'Bulan berjalan' },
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