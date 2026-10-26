import { env } from '../../config/env.js'
import { ApiError } from '../errors.js'
import { ORDER_STATUS, PAYMENT_STATUS } from '../order-status.js'
import { prisma } from '../prisma.js'
import { createQrisPayment, isSumopodConfigured } from './sumopod.js'

/**
 * Pembayaran QRIS untuk pesanan.
 *
 * Alur: pelanggan menekan "Bayar dengan QRIS" di halaman status, server membuat
 * payment link di SumoPod, lalu status pesanan berubah otomatis ketika webhook
 * `payment.completed` diterima. Bukti transfer manual tetap tersedia sebagai
 * jalur cadangan.
 */

function webBaseUrl() {
  return (env.CLIENT_ORIGIN.split(',')[0] || '').trim().replace(/\/$/, '')
}

function returnUrls(order) {
  const base = `${webBaseUrl()}/pesanan/${order.orderNumber}?token=${order.accessToken}`
  return {
    successUrl: `${base}&paid=1`,
    cancelUrl: `${base}&cancel=1`,
  }
}

function isStillPending(intent) {
  if (intent.status !== 'PENDING') return false
  if (!intent.expiresAt) return true
  return intent.expiresAt.getTime() > Date.now()
}

export async function startOrderPayment(orderId) {
  if (!isSumopodConfigured()) {
    throw new ApiError(
      503,
      'PAYMENT_NOT_CONFIGURED',
      'Pembayaran QRIS belum diaktifkan oleh pemilik depot.',
    )
  }

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      payments: { orderBy: { createdAt: 'desc' }, take: 5 },
    },
  })

  if (!order) throw ApiError.notFound('Pesanan tidak ditemukan.')

  if (order.status === ORDER_STATUS.DIBATALKAN) {
    throw ApiError.unprocessable('Pesanan yang dibatalkan tidak dapat dibayar.')
  }

  if (order.convertedTransactionId) {
    throw ApiError.conflict('Pesanan ini sudah selesai menjadi transaksi.')
  }

  if (order.paymentMethod !== 'NON_TUNAI') {
    throw ApiError.unprocessable(
      'Pesanan ini memakai pembayaran tunai. Ubah metode pembayaran ke non-tunai untuk membayar QRIS.',
    )
  }

  if (order.paymentStatus === PAYMENT_STATUS.LUNAS) {
    throw ApiError.conflict('Pesanan ini sudah lunas.')
  }

  const amount = Number(order.totalAmount ?? 0)
  if (!Number.isInteger(amount) || amount <= 0) {
    throw ApiError.unprocessable('Total pesanan belum valid untuk pembayaran QRIS.')
  }

  const pending = order.payments.find(isStillPending)
  if (pending) {
    return {
      reused: true,
      paymentUrl: pending.paymentLinkUrl,
      expiresAt: pending.expiresAt,
      status: pending.status,
      providerPaymentId: pending.providerPaymentId,
    }
  }

  const urls = returnUrls(order)
  const attempt = (order.payments?.length ?? 0) + 1
  const externalOrderId = `${order.orderNumber}-${attempt}-${Date.now().toString(36).slice(-4).toUpperCase()}`

  const payment = await createQrisPayment({
    orderNumber: externalOrderId,
    amount,
    successUrl: urls.successUrl,
    cancelUrl: urls.cancelUrl,
  })

  const expiresAt = payment.expires_at ? new Date(payment.expires_at) : null
  const paymentId = String(payment.payment_id)
  const paymentUrl = String(payment.payment_link_url)

  const intent = await prisma.$transaction(async (tx) => {
    const created = await tx.paymentIntent.create({
      data: {
        orderId: order.id,
        provider: 'SUMOPOD',
        providerPaymentId: paymentId,
        externalOrderId,
        amount,
        fee: Number.isInteger(payment.fee) ? payment.fee : null,
        netAmount: Number.isInteger(payment.net_amount) ? payment.net_amount : null,
        paymentLinkUrl: paymentUrl,
        status: 'PENDING',
        expiresAt,
        rawPayload: payment,
      },
    })

    await tx.order.update({
      where: { id: order.id },
      data: { paymentStatus: PAYMENT_STATUS.MENUNGGU_PEMBAYARAN },
    })

    await tx.orderEvent.create({
      data: {
        orderId: order.id,
        status: 'TAUTAN_PEMBAYARAN_DIBUAT',
        note: `Tautan QRIS ${paymentId} dibuat`,
        actorType: 'CUSTOMER',
      },
    })

    return created
  })

  return {
    reused: false,
    paymentUrl: intent.paymentLinkUrl,
    expiresAt: intent.expiresAt,
    status: intent.status,
    providerPaymentId: intent.providerPaymentId,
  }
}

const EVENT_STATUS = {
  'payment.completed': 'COMPLETED',
  'payment.failed': 'FAILED',
  'payment.expired': 'EXPIRED',
}

/**
 * Menangani webhook SumoPod secara idempotent. Dipanggil dari route publik
 * setelah token/signature diverifikasi.
 */
export async function handleSumopodEvent({ eventType, data }) {
  const nextStatus = EVENT_STATUS[eventType]
  const paymentId = data?.payment_id || data?.id
  if (!nextStatus || !paymentId) {
    return { handled: false, reason: 'ignored' }
  }

  const intent = await prisma.paymentIntent.findUnique({
    where: { providerPaymentId: String(paymentId) },
    include: { order: true },
  })

  if (!intent) {
    return { handled: false, reason: 'unknown_payment' }
  }

  if (intent.status === nextStatus) {
    return { handled: true, reason: 'already_processed' }
  }

  const paidAt = data.paid_at ? new Date(data.paid_at) : new Date()
  const expectedAmount = intent.order.totalAmount ?? 0
  const amountMismatch =
    Number.isFinite(Number(data.amount)) && Number(data.amount) !== expectedAmount

  await prisma.$transaction(async (tx) => {
    await tx.paymentIntent.update({
      where: { id: intent.id },
      data: {
        status: nextStatus,
        ...(Number.isFinite(Number(data.fee)) ? { fee: Number(data.fee) } : {}),
        ...(Number.isFinite(Number(data.net_amount))
          ? { netAmount: Number(data.net_amount) }
          : {}),
        ...(nextStatus === 'COMPLETED' ? { paidAt } : {}),
        rawPayload: data,
      },
    })

    if (nextStatus === 'COMPLETED') {
      if (intent.order.paymentStatus !== PAYMENT_STATUS.LUNAS) {
        await tx.order.update({
          where: { id: intent.orderId },
          data: {
            paymentStatus: PAYMENT_STATUS.LUNAS,
            paidAt,
          },
        })
      }

      const existing = await tx.orderEvent.findFirst({
        where: { orderId: intent.orderId, status: 'PEMBAYARAN_DITERIMA' },
        select: { id: true },
      })

      if (!existing) {
        await tx.orderEvent.create({
          data: {
            orderId: intent.orderId,
            status: 'PEMBAYARAN_DITERIMA',
            note: `QRIS ${intent.providerPaymentId}${amountMismatch ? ' (nominal gateway berbeda dari total pesanan)' : ''}`,
            actorType: 'SYSTEM',
          },
        })
      }

      return
    }

    if (
      nextStatus === 'FAILED' ||
      nextStatus === 'EXPIRED'
    ) {
      if (intent.order.paymentStatus === PAYMENT_STATUS.MENUNGGU_PEMBAYARAN) {
        await tx.order.update({
          where: { id: intent.orderId },
          data: { paymentStatus: PAYMENT_STATUS.BELUM_BAYAR },
        })
      }

      await tx.orderEvent.create({
        data: {
          orderId: intent.orderId,
          status:
            nextStatus === 'FAILED' ? 'PEMBAYARAN_GAGAL' : 'PEMBAYARAN_KEDALUWARSA',
          note: `QRIS ${intent.providerPaymentId}`,
          actorType: 'SYSTEM',
        },
      })
    }
  })

  return { handled: true, status: nextStatus }
}
