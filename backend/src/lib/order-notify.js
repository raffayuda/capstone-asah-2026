import { env } from '../config/env.js'
import { getPrimaryWebOrigin } from './origin.js'
import { prisma } from './prisma.js'
import { isTelegramEnabledAsync, sendTelegramMessage } from './telegram/client.js'
import { isWhatsappConfigured, sendWhatsappMessage } from './whatsapp/fonnte.js'

/**
 * Notifikasi WhatsApp keluar untuk pesanan.
 *
 * Tujuan utamanya bukan promosi, tapi agar pelanggan tidak kehilangan tautan
 * status pesanan: tautan yang sama dikirim ke WhatsApp mereka sesaat setelah
 * pesanan dibuat dan setiap kali status berubah.
 *
 * Pengiriman bersifat best-effort: kegagalan Fonnte tidak boleh menggagalkan
 * pembuatan atau perubahan pesanan.
 */

function webBaseUrl() {
  return getPrimaryWebOrigin()
}

function statusLink(order) {
  return `${webBaseUrl()}/pesanan/${order.orderNumber}?token=${order.accessToken}`
}

function buildMessage(order) {
  const link = statusLink(order)

  switch (order.status) {
    case 'DIKONFIRMASI':
      return `Pesanan ${order.orderNumber} sudah dikonfirmasi petugas depot.\n\nLacak status: ${link}`
    case 'DIPROSES':
      return `Pesanan ${order.orderNumber} sedang diproses.\n\nLacak status: ${link}`
    case 'SELESAI':
      return `Pesanan ${order.orderNumber} sudah selesai. Terima kasih sudah memesan di Depot Air Minum Tirta Mandiri.\n\nRincian: ${link}`
    case 'DIBATALKAN':
      return `Pesanan ${order.orderNumber} dibatalkan${order.cancelReason ? `: ${order.cancelReason}` : ''}.\n\nSilakan hubungi depot bila perlu pesanan baru.`
    default:
      return `Pesanan ${order.orderNumber} sudah kami terima.\n\nLacak status dan unggah bukti pembayaran di sini:\n${link}\n\nSimpan tautan ini agar status pesanan tidak hilang.`
  }
}

export async function notifyOrderStatus(orderId) {
  const canWa = Boolean(env.ORDER_NOTIFY_WHATSAPP && isWhatsappConfigured())
  const canTg = Boolean(env.ORDER_NOTIFY_TELEGRAM && (await isTelegramEnabledAsync()))
  if (!canWa && !canTg) return false

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      orderNumber: true,
      accessToken: true,
      customerPhone: true,
      status: true,
      cancelReason: true,
      customer: { select: { telegramChatId: true } },
    },
  })

  if (!order) return false

  const message = buildMessage(order)
  let notified = false

  if (canTg && order.customer?.telegramChatId) {
    try {
      await sendTelegramMessage({ chatId: order.customer.telegramChatId, text: message })
      await prisma.telegramMessage
        .create({
          data: {
            direction: 'OUT',
            chatId: order.customer.telegramChatId,
            body: message,
            orderId,
          },
        })
        .catch(() => {})
      notified = true
    } catch (error) {
      console.error('[order-notify] gagal mengirim Telegram:', error?.message)
    }
  }

  if (!canWa || !order.customerPhone) return notified

  let timer

  try {
    await Promise.race([
      sendWhatsappMessage({ target: order.customerPhone, message }),
      new Promise((resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error('Batas waktu notifikasi terlampaui.')),
          3500,
        )
      }),
    ])

    await prisma.whatsappMessage
      .create({
        data: {
          direction: 'OUT',
          sender: order.customerPhone,
          body: message,
        },
      })
      .catch(() => {})

    return true
  } catch (error) {
    console.error('[order-notify] gagal mengirim WhatsApp:', error?.message)
    return notified
  } finally {
    if (timer) clearTimeout(timer)
  }
}
