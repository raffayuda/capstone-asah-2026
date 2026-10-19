import { Badge } from '@/components/ui/badge'
import {
  orderStatusLabel,
  paymentMethodLabel,
  transactionStatusLabel,
  verificationStatusLabel,
} from '@/lib/constants'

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

const ORDER_STATUS_VARIANT = {
  BARU: 'warning',
  DIKONFIRMASI: 'info',
  DIPROSES: 'info',
  SELESAI: 'success',
  DIBATALKAN: 'destructive',
}

export function OrderStatusBadge({ status }) {
  return (
    <Badge variant={ORDER_STATUS_VARIANT[status] ?? 'neutral'}>
      {orderStatusLabel(status)}
    </Badge>
  )
}