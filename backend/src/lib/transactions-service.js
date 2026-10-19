import { ApiError } from './errors.js'
import { prisma } from './prisma.js'
import { jakartaDateKey } from './datetime.js'

/**
 * Logika transaksi yang dipakai bersama oleh endpoint transaksi dan konversi
 * pesanan WhatsApp. Ditaruh di satu tempat agar aturan integritas (harga dari
 * katalog, produk nonaktif ditolak, total dihitung server) hanya ada sekali.
 */

/**
 * Validasi & siapkan item transaksi dari katalog produk.
 *
 * - Menolak produk yang tidak ada atau nonaktif.
 * - Menggabungkan item dengan produk sama.
 * - Mengambil harga dari katalog (klien tidak pernah menentukan harga/total).
 */
export async function buildTransactionItems(rawItems) {
  const merged = new Map()

  for (const row of rawItems) {
    const product = await prisma.product.findUnique({ where: { id: row.productId } })

    if (!product) {
      throw ApiError.unprocessable(`Produk tidak ditemukan: ${row.productId}.`)
    }

    if (!product.isActive) {
      throw ApiError.unprocessable(
        `Produk "${product.name}" sedang nonaktif dan tidak dapat ditambahkan.`,
      )
    }

    const existing = merged.get(product.id)
    merged.set(product.id, {
      product,
      quantity: existing ? existing.quantity + row.quantity : row.quantity,
    })
  }

  return [...merged.values()].map((entry) => ({
    productId: entry.product.id,
    productNameSnapshot: entry.product.name,
    unitPriceSnapshot: entry.product.price,
    quantity: entry.quantity,
    subtotal: entry.product.price * entry.quantity,
  }))
}

export function sumItems(items) {
  return items.reduce((sum, item) => sum + item.subtotal, 0)
}

/** Nomor transaksi unik dengan pola TRX-YYYYMMDD-XXXXXX. */
export async function generateTransactionNumber(dateKey = jakartaDateKey()) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const suffix = Math.random().toString(36).slice(2, 8).toUpperCase()
    const candidate = `TRX-${dateKey.replace(/-/g, '')}-${suffix}`

    const exists = await prisma.transaction.findUnique({
      where: { transactionNumber: candidate },
      select: { id: true },
    })

    if (!exists) return candidate
  }

  throw ApiError.conflict('Gagal membuat nomor transaksi unik. Silakan coba lagi.')
}

/** Nomor pesanan unik dengan pola ORD-YYYYMMDD-XXXXXX. */
export async function generateOrderNumber(dateKey = jakartaDateKey()) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const suffix = Math.random().toString(36).slice(2, 8).toUpperCase()
    const candidate = `ORD-${dateKey.replace(/-/g, '')}-${suffix}`

    const exists = await prisma.order.findUnique({
      where: { orderNumber: candidate },
      select: { id: true },
    })

    if (!exists) return candidate
  }

  throw ApiError.conflict('Gagal membuat nomor pesanan unik. Silakan coba lagi.')
}
