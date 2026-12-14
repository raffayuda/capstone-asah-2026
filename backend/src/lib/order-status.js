/**
 * Status pesanan, status pembayaran, dan aturan transisinya.
 *
 * Satu sumber kebenaran untuk backend dan (lewat `constants.js` di frontend)
 * label yang dipakai di antarmuka. Pesanan tidak pernah melompati tahap:
 * BARU -> DIKONFIRMASI -> DIPROSES -> SELESAI, atau DIBATALKAN dari tahap mana
 * pun sebelum selesai.
 */

export const ORDER_STATUS = {
  BARU: 'BARU',
  DIKONFIRMASI: 'DIKONFIRMASI',
  DIPROSES: 'DIPROSES',
  SELESAI: 'SELESAI',
  DIBATALKAN: 'DIBATALKAN',
}

export const ORDER_STATUS_VALUES = Object.values(ORDER_STATUS)

export const ORDER_STATUS_LABEL = {
  BARU: 'Baru',
  DIKONFIRMASI: 'Dikonfirmasi',
  DIPROSES: 'Diproses',
  SELESAI: 'Selesai',
  DIBATALKAN: 'Dibatalkan',
}

export const PAYMENT_STATUS = {
  BELUM_BAYAR: 'BELUM_BAYAR',
  MENUNGGU_PEMBAYARAN: 'MENUNGGU_PEMBAYARAN',
  MENUNGGU_VERIFIKASI: 'MENUNGGU_VERIFIKASI',
  LUNAS: 'LUNAS',
}

export const PAYMENT_STATUS_VALUES = Object.values(PAYMENT_STATUS)

export const PAYMENT_STATUS_LABEL = {
  BELUM_BAYAR: 'Belum dibayar',
  MENUNGGU_PEMBAYARAN: 'Menunggu pembayaran',
  MENUNGGU_VERIFIKASI: 'Menunggu verifikasi',
  LUNAS: 'Lunas',
}

export const FULFILLMENT_TYPE = {
  PICKUP: 'PICKUP',
  DELIVERY: 'DELIVERY',
}

export const FULFILLMENT_TYPE_VALUES = Object.values(FULFILLMENT_TYPE)

export const FULFILLMENT_TYPE_LABEL = {
  PICKUP: 'Ambil di depot',
  DELIVERY: 'Diantar',
}

export const ORDER_SOURCE_LABEL = {
  WEB: 'Web',
  WHATSAPP: 'WhatsApp',
  MANUAL: 'Manual',
  LANGGANAN: 'Langganan',
}

export const PROOF_VERIFICATION = {
  UNVERIFIED: 'UNVERIFIED',
  VERIFIED: 'VERIFIED',
  REJECTED: 'REJECTED',
}

/**
 * Transisi yang boleh dilakukan petugas lewat PATCH status. SELESAI tidak
 * termasuk: pesanan hanya selesai lewat `completeOrder` yang sekaligus membuat
 * transaksi, supaya laporan keuangan tidak pernah terlewat.
 */
export const STAFF_TRANSITIONS = {
  BARU: ['DIKONFIRMASI', 'DIBATALKAN'],
  DIKONFIRMASI: ['DIPROSES', 'DIBATALKAN'],
  DIPROSES: ['DIBATALKAN'],
  SELESAI: [],
  DIBATALKAN: [],
}

/** Label timeline untuk event yang bukan status pesanan. */
export const ORDER_EVENT_LABEL = {
  BUKTI_DIUPLOAD: 'Bukti pembayaran diunggah',
  BUKTI_DIVERIFIKASI: 'Bukti pembayaran diverifikasi',
  BUKTI_DITOLAK: 'Bukti pembayaran ditolak',
  TAUTAN_PEMBAYARAN_DIBUAT: 'Tautan pembayaran QRIS dibuat',
  PEMBAYARAN_DITERIMA: 'Pembayaran QRIS diterima',
  PEMBAYARAN_GAGAL: 'Pembayaran gagal',
  PEMBAYARAN_KEDALUWARSA: 'Tautan pembayaran kedaluwarsa',
  LANGGANAN_DIBUAT: 'Langganan dibuat',
  PESANAN_ULANG: 'Pesanan ulang dibuat',
  PESANAN_DIUBAH: 'Detail pesanan diperbarui',
  ...ORDER_STATUS_LABEL,
}

export function isOrderStatus(value) {
  return ORDER_STATUS_VALUES.includes(value)
}

export function isPaymentStatus(value) {
  return PAYMENT_STATUS_VALUES.includes(value)
}

export function isFulfillmentType(value) {
  return FULFILLMENT_TYPE_VALUES.includes(value)
}
