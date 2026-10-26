import { Badge } from '@/components/ui/badge'
import {
  fulfillmentLabel,
  orderSourceLabel,
  orderStatusLabel,
  paymentMethodLabel,
  paymentStatusLabel,
  transactionStatusLabel,
  verificationStatusLabel,
} from '@/lib/constants'

const ORDER_VARIANT = {
  BARU: 'warning',
  DIKONFIRMASI: 'info',
  DIPROSES: 'info',
  SELESAI: 'success',
  DIBATALKAN: 'destructive',
}

const PAYMENT_VARIANT = {
  BELUM_BAYAR: 'outline',
  MENUNGGU_PEMBAYARAN: 'info',
  MENUNGGU_VERIFIKASI: 'warning',
  LUNAS: 'success',
}

export function TransactionStatusBadge({ status }) {
  return (
    <Badge variant={status === 'SELESAI' ? 'success' : 'destructive'}>
      {transactionStatusLabel(status)}
    </Badge>
  )
}

export function PaymentMethodBadge({ method }) {
  return (
    <Badge variant={method === 'TUNAI' ? 'secondary' : 'info'}>
      {paymentMethodLabel(method)}
    </Badge>
  )
}

export function VerificationStatusBadge({ status }) {
  if (!status) return <Badge variant="neutral">Tanpa bukti</Badge>

  const variant =
    status === 'VERIFIED'
      ? 'success'
      : status === 'REJECTED'
        ? 'destructive'
        : 'warning'

  return <Badge variant={variant}>{verificationStatusLabel(status)}</Badge>
}

export function OrderStatusBadge({ status }) {
  return (
    <Badge variant={ORDER_VARIANT[status] ?? 'neutral'}>
      {orderStatusLabel(status)}
    </Badge>
  )
}

export function PaymentStatusBadge({ status }) {
  return (
    <Badge variant={PAYMENT_VARIANT[status] ?? 'neutral'}>
      {paymentStatusLabel(status)}
    </Badge>
  )
}

export function FulfillmentBadge({ type }) {
  return <Badge variant="outline">{fulfillmentLabel(type)}</Badge>
}

export function OrderSourceBadge({ source }) {
  return <Badge variant="neutral">{orderSourceLabel(source)}</Badge>
}
