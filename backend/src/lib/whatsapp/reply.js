import { formatOpeningHours, formatRupiah } from '../ai/knowledge.js'

/**
 * Balasan WhatsApp berbasis aturan (rule based).
 *
 * Semua jawaban diambil dari data depot di database — tidak ada model generatif,
 * sehingga cepat, gratis, deterministik, dan tidak mungkin mengarang fakta.
 * Jawaban hanya dipakai sebagai tahap awal; keluhan dan pesanan tetap diarahkan
 * ke petugas manusia.
 */

const MAX_REPLY_CHARS = 1200

function contactLine(profile) {
  const parts = []

  if (profile?.whatsapp?.trim()) parts.push(`WhatsApp ${profile.whatsapp.trim()}`)
  else if (profile?.phone?.trim()) parts.push(`Telepon ${profile.phone.trim()}`)

  if (profile?.instagram?.trim()) parts.push(`Instagram ${profile.instagram.trim()}`)

  return parts.length ? `Kontak: ${parts.join(' · ')}` : null
}

function hoursLines(openingHours) {
  const formatted = formatOpeningHours(openingHours)
  if (!formatted) return null
  return formatted.split('; ').map((entry) => `• ${entry}`)
}

function priceLines(products) {
  if (products.length === 0) {
    return ['• Belum ada layanan aktif yang terdaftar di sistem.']
  }

  return products.map(
    (product) =>
      `• ${product.name}: ${formatRupiah(product.price)}${
        product.description ? ` (${product.description})` : ''
      }`,
  )
}

export function buildRuleBasedReply({ intent, profile, products = [], order = null, hasAttachment = false }) {
  const lines = []

  switch (intent) {
    case 'harga_produk': {
      lines.push('Berikut daftar harga layanan kami:')
      lines.push(...priceLines(products))
      lines.push('', 'Harga dapat berubah. Untuk jumlah banyak, silakan konfirmasi ke petugas.')
      break
    }

    case 'pemesanan': {
      if (order && order.items && order.items.length > 0) {
        lines.push(`Terima kasih, pesanan Anda sudah kami catat dengan nomor ${order.orderNumber}:`)
        for (const item of order.items) {
          const name = item.productNameSnapshot || item.productName || 'Galon'
          lines.push(`• ${item.quantity}x ${name}`)
        }
        if (order.totalAmount) {
          lines.push(`Total: ${formatRupiah(order.totalAmount)}`)
        }
        if (order.address) {
          lines.push(`Alamat pengantaran: ${order.address}`)
          lines.push('', 'Petugas depot akan segera mengonfirmasi dan memproses pengantaran. Mohon ditunggu ya kak 🙏')
        } else {
          lines.push('', 'Bisa infokan alamat pengantaran dan apakah mau bayar tunai / transfer?')
        }
      } else if (order) {
        lines.push(`Terima kasih, pesanan Anda sudah kami catat dengan nomor ${order.orderNumber}.`)
        lines.push(
          'Petugas depot akan mengonfirmasi jumlah, total, dan jadwal pengantaran sebelum pesanan diproses.',
        )
      } else {
        lines.push('Baik, kami bantu proses pemesanan.')
        lines.push(
          'Mohon sebutkan: jumlah galon, jenis layanan (19L / 6L), dan alamat pengantaran. Contoh: "pesan 2 galon 19 liter, antar ke Jalan Melati 5".',
        )
      }
      break
    }

    case 'jam_operasional': {
      const hours = hoursLines(profile?.openingHours)

      if (hours) {
        lines.push('Jam operasional depot:')
        lines.push(...hours)
        lines.push('', 'Jadwal dapat berubah pada hari libur. Silakan konfirmasi ke petugas.')
      } else {
        lines.push(
          'Jam operasional depot belum diisi pada sistem kami, jadi saya belum bisa memastikan.',
        )
        lines.push('Silakan hubungi petugas depot untuk memastikan jam buka hari ini.')
      }
      break
    }

    case 'informasi_umum': {
      lines.push('Informasi depot:')

      if (profile?.name?.trim()) lines.push(`• Nama: ${profile.name.trim()}`)
      lines.push(`• Alamat: ${profile?.address?.trim() || 'belum diisi pemilik depot'}`)
      lines.push(`• Telepon: ${profile?.phone?.trim() || 'belum diisi pemilik depot'}`)
      lines.push(`• WhatsApp: ${profile?.whatsapp?.trim() || 'belum diisi pemilik depot'}`)

      const hours = hoursLines(profile?.openingHours)
      if (hours) {
        lines.push('', 'Jam operasional:')
        lines.push(...hours)
      } else {
        lines.push('• Jam operasional: belum diisi pemilik depot')
      }

      if (products.length > 0) {
        lines.push('', 'Layanan & harga:')
        lines.push(...priceLines(products))
      }
      break
    }

    case 'keluhan': {
      lines.push('Mohon maaf atas ketidaknyamanan yang Anda alami.')
      lines.push(
        'Keluhan Anda sudah kami catat dan akan diteruskan ke petugas depot untuk ditindaklanjuti.',
      )
      lines.push(
        'Mohon sebutkan nomor pesanan atau tanggal transaksi agar pengecekan lebih cepat.',
      )
      break
    }

    default: {
      if (hasAttachment) {
        lines.push(
          'Terima kasih, lampiran Anda sudah kami terima dan akan diperiksa petugas depot.',
        )
      } else {
        lines.push('Terima kasih sudah menghubungi Depot Air Minum Tirta Mandiri.')
      }

      lines.push('Saya dapat membantu informasi berikut:')
      lines.push('• Harga galon isi ulang')
      lines.push('• Jam operasional depot')
      lines.push('• Alamat dan kontak depot')
      lines.push('• Pemesanan galon')
      lines.push('', 'Contoh: "berapa harga galon isi ulang?"')
      break
    }
  }

  const contact = contactLine(profile)
  if (contact) lines.push('', contact)

  return lines.join('\n').trim().slice(0, MAX_REPLY_CHARS)
}
