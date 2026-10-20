const STORAGE_KEY = 'tirta-orders'
const MAX_ENTRIES = 10

/**
 * Penyimpanan ringan di perangkat untuk mengingat pesanan terakhir.
 *
 * Ini bukan pengganti tautan status: token tetap diperlukan untuk membuka
 * pesanan. Fungsinya hanya membantu pelanggan kembali ke pesanan yang dibuat
 * dari browser yang sama. Pemulihan lintas perangkat memakai nomor pesanan +
 * nomor WhatsApp pada halaman /pesanan.
 */
export function readStoredOrders() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
    if (!Array.isArray(value)) return []
    return value.filter((row) => row?.orderNumber && row?.token)
  } catch {
    return []
  }
}

export function readStoredToken(orderNumber) {
  return readStoredOrders().find((row) => row.orderNumber === orderNumber)?.token ?? ''
}

export function rememberOrder({ orderNumber, accessToken }) {
  if (!orderNumber || !accessToken) return

  try {
    const entry = {
      orderNumber,
      token: accessToken,
      createdAt: new Date().toISOString(),
    }

    const next = [
      entry,
      ...readStoredOrders().filter((row) => row.orderNumber !== orderNumber),
    ].slice(0, MAX_ENTRIES)

    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* penyimpanan lokal opsional, abaikan bila diblokir */
  }
}

export function forgetOrder(orderNumber) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(readStoredOrders().filter((row) => row.orderNumber !== orderNumber)),
    )
  } catch {
    /* abaikan */
  }
}
