import { env } from '../../config/env.js'
import { formatOpeningHours, formatRupiah } from '../ai/knowledge.js'

function getTrackingUrl(order) {
  if (!order?.orderNumber || !order?.accessToken) return null
  const base = (env.CLIENT_ORIGIN.split(',')[0] || '').trim().replace(/\/$/, '')
  return `${base}/pesanan/${order.orderNumber}?token=${order.accessToken}`
}

function getQrisImageUrl() {
  const base = (env.CLIENT_ORIGIN.split(',')[0] || '').trim().replace(/\/$/, '')
  return `${base}/qris.png`
}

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
        lines.push(`Terima kasih, pesanan Anda sudah kami catat dengan nomor #${order.orderNumber}:`)
        if (order.customerName) {
          lines.push(`• Atas nama: ${order.customerName}`)
        }
        for (const item of order.items) {
          const name = item.productNameSnapshot || item.productName || 'Galon'
          lines.push(`• ${item.quantity}x ${name}`)
        }
        if (order.totalAmount) {
          lines.push(`• Total: ${formatRupiah(order.totalAmount)}`)
        }

        const isDelivery = order.fulfillmentType === 'DELIVERY' || Boolean(order.address)
        const isPickup = order.fulfillmentType === 'PICKUP'

        if (isDelivery) {
          lines.push('• Metode: Diantar')
          if (order.address) {
            lines.push(`• Alamat: ${order.address}`)
          }
        } else if (isPickup) {
          lines.push('• Metode: Diambil sendiri di depot')
        }

        if (order.paymentMethod === 'TUNAI') {
          lines.push('• Pembayaran: Tunai / COD')
        } else if (order.paymentMethod === 'NON_TUNAI') {
          lines.push('• Pembayaran: Non-Tunai (Transfer / QRIS)')
        }

        const missing = []
        if (!order.customerName) missing.push('atas nama siapa')
        if (!isDelivery && !isPickup) missing.push('mau diantar atau diambil di depot')
        if (isDelivery && !order.address) missing.push('alamat lengkap pengantaran')
        if (!order.paymentMethod) missing.push('metode pembayaran (Tunai/COD atau Non-Tunai/Transfer)')

        if (missing.length > 0) {
          lines.push('', `Boleh infokan ${missing.join(', ')} kak?`)
        }

        if (!order.paymentMethod) {
          lines.push(
            '',
            'Metode pembayaran:',
            '• Tunai / COD (bayar langsung saat galon sampai / diambil)',
            '• Non-Tunai (Transfer / QRIS). Jika transfer, foto bukti transfer bisa langsung dikirim ke chat ini. 🙏',
          )
        } else if (order.paymentMethod === 'NON_TUNAI') {
          const trackUrl = getTrackingUrl(order)
          lines.push(
            '',
            'Kode QRIS (A/N: RAFFA NAGOK):',
            trackUrl
              ? `Silakan scan barcode QRIS atau buka rincian pesanan di sini:\n${trackUrl}`
              : `Barcode QRIS dapat dilihat di sini:\n${getQrisImageUrl()}`,
            '',
            'Setelah transfer, silakan kirimkan foto bukti transfer ke chat WhatsApp ini agar otomatis masuk ke sistem depot. 🙏',
          )
        } else {
          lines.push(
            '',
            'Pembayaran Tunai / COD bisa diserahkan saat galon diantar atau saat diambil di depot ya kak. 🙏',
          )
        }
      } else if (order) {
        lines.push(`Terima kasih, pesanan Anda sudah kami catat dengan nomor #${order.orderNumber}.`)
        lines.push(
          'Mohon infokan atas nama siapa, mau diantar atau diambil di depot, jumlah galon, serta metode pembayaran (Tunai/COD atau Non-Tunai/Transfer) kak.',
        )
      } else {
        lines.push('Halo! Siap, kami bantu proses pemesanan galon.')
        lines.push(
          'Bisa tolong infokan:',
          '1. Atas nama siapa pemesanannya?',
          '2. Berapa galon & ukuran berapa (19L atau 6L)?',
          '3. Mau diantar (sertakan alamat lengkap) atau diambil langsung di depot?',
          '4. Pembayaran mau Tunai / COD atau Non-Tunai (QRIS / Transfer)?',
          '',
          'Catatan: Jika memilih Non-Tunai, foto barcode QRIS (A/N RAFFA NAGOK) akan otomatis kami kirimkan ke chat ini. Bukti transfer bisa langsung difoto dan dikirim ke sini. 🙏',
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
