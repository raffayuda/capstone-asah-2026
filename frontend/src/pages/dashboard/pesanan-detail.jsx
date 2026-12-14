import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  ExternalLink,
  MessageCircle,
  Pencil,
  Phone,
  ReceiptText,
  Repeat2,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  Wallet,
  XCircle,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'

import { ConfirmDeleteDialog, RecordEditDialog } from '@/components/record-crud-dialogs'
import { ErrorState, LoadingState } from '@/components/state-blocks'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  FulfillmentBadge,
  OrderSourceBadge,
  OrderStatusBadge,
  PaymentStatusBadge,
} from '@/components/status-badges'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuth } from '@/context/auth-context'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints, mediaUrl } from '@/lib/api'
import { PAYMENT_METHODS, getProofVisionWarning, orderStatusLabel } from '@/lib/constants'
import { formatDateTime, formatRupiah } from '@/lib/format'
import { cn } from '@/lib/utils'

const EVENT_LABEL = {
  BUKTI_DIUPLOAD: 'Bukti pembayaran diunggah',
  BUKTI_DIVERIFIKASI: 'Bukti pembayaran diverifikasi',
  BUKTI_DITOLAK: 'Bukti pembayaran ditolak',
  TAUTAN_PEMBAYARAN_DIBUAT: 'Tautan pembayaran QRIS dibuat',
  PEMBAYARAN_DITERIMA: 'Pembayaran QRIS diterima',
  PEMBAYARAN_GAGAL: 'Pembayaran gagal',
  PEMBAYARAN_KEDALUWARSA: 'Tautan pembayaran kedaluwarsa',
  PESANAN_ULANG: 'Pesanan ulang dibuat',
  PESANAN_DIUBAH: 'Detail pesanan diperbarui',
  LANGGANAN_DIBUAT: 'Langganan dibuat',
}

function eventLabel(status) {
  return EVENT_LABEL[status] ?? orderStatusLabel(status)
}

export function PesananDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { isOwner } = useAuth()

  const resource = useApiResource(
    ({ signal }) => api.get(`${endpoints.orders}/${id}`, { signal }),
    [id],
  )

  const order = resource.data?.data ?? null

  const [busy, setBusy] = useState('')
  const [completeOpen, setCompleteOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [completeForm, setCompleteForm] = useState({
    paymentMethod: '',
    markPaid: false,
    notes: '',
  })
  const [cancelReason, setCancelReason] = useState('')
  const [proofNote, setProofNote] = useState('')
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  async function runStatus(status, message) {
    setBusy('status')
    try {
      await api.patch(`${endpoints.orders}/${id}/status`, { status })
      toast.success(message)
      await resource.reload()
    } catch (caught) {
      toast.error(caught?.message || 'Gagal memperbarui status.')
    } finally {
      setBusy('')
    }
  }

  async function handleComplete() {
    setBusy('complete')
    try {
      const response = await api.post(`${endpoints.orders}/${id}/complete`, {
        paymentMethod: completeForm.paymentMethod || order.paymentMethod,
        markPaid: completeForm.markPaid,
        notes: completeForm.notes.trim() || undefined,
      })

      const transaction = response?.data?.transaction
      toast.success(
        transaction?.transactionNumber
          ? `Transaksi ${transaction.transactionNumber} dibuat.`
          : 'Pesanan diselesaikan.',
      )
      setCompleteOpen(false)
      await resource.reload()
    } catch (caught) {
      toast.error(caught?.message || 'Gagal menyelesaikan pesanan.')
    } finally {
      setBusy('')
    }
  }

  async function handleCancel() {
    if (cancelReason.trim().length < 5) {
      toast.error('Alasan pembatalan minimal 5 karakter.')
      return
    }

    setBusy('cancel')
    try {
      await api.post(`${endpoints.orders}/${id}/cancel`, { reason: cancelReason.trim() })
      toast.success('Pesanan dibatalkan.')
      setCancelOpen(false)
      await resource.reload()
    } catch (caught) {
      toast.error(caught?.message || 'Gagal membatalkan pesanan.')
    } finally {
      setBusy('')
    }
  }

  async function handleRepeat() {
    setBusy('repeat')
    try {
      const response = await api.post(`${endpoints.orders}/${id}/repeat`)
      const created = response?.data
      toast.success(`Pesanan baru ${created.orderNumber} dibuat.`)
      navigate(`/dashboard/pesanan/${created.id}`)
    } catch (caught) {
      toast.error(caught?.message || 'Gagal membuat pesanan ulang.')
    } finally {
      setBusy('')
    }
  }

  async function handleVerifyProof(decision) {
    setBusy(decision)
    try {
      await api.post(`${endpoints.orders}/${id}/proof/verify`, {
        decision,
        note: proofNote.trim() || undefined,
      })
      toast.success(
        decision === 'VERIFIED' ? 'Bukti pembayaran diverifikasi.' : 'Bukti pembayaran ditolak.',
      )
      setProofNote('')
      await resource.reload()
    } catch (caught) {
      toast.error(caught?.message || 'Gagal memverifikasi bukti.')
    } finally {
      setBusy('')
    }
  }

  async function handleAnalyzeProof() {
    setBusy('analyze')
    try {
      const response = await api.post(`${endpoints.orders}/${id}/proof/analyze`)
      if (response?.data?.analysis?.noteText) {
        toast.success('Analisis Vision AI selesai.')
      } else {
        toast.info('Vision AI belum tersedia atau gambar belum dapat terbaca.')
      }
      await resource.reload()
    } catch (caught) {
      toast.error(caught?.message || 'Gagal menganalisis bukti pembayaran dengan Vision AI.')
    } finally {
      setBusy('')
    }
  }

  async function handleGenerateQris() {
    setBusy('qris')
    try {
      const response = await api.post(`${endpoints.orders}/${id}/pay`)
      const url = response?.data?.paymentUrl
      if (url) {
        try {
          await navigator.clipboard.writeText(url)
          toast.success('Tautan QRIS berhasil disalin ke clipboard.')
        } catch {
          toast.success('Tautan QRIS berhasil dibuat.')
        }
      }
      await resource.reload()
    } catch (caught) {
      toast.error(caught?.message || 'Gagal membuat tautan QRIS.')
    } finally {
      setBusy('')
    }
  }

  if (resource.loading) {
    return (
      <div className="space-y-4">
        <LoadingState rows={4} />
      </div>
    )
  }

  if (resource.error) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/dashboard/pesanan">
            <ArrowLeft aria-hidden="true" />
            Kembali ke pesanan
          </Link>
        </Button>
        <ErrorState error={resource.error} onRetry={resource.reload} />
      </div>
    )
  }

  if (!order) return null

  const locked = Boolean(order.convertedTransactionId) || order.status === 'DIBATALKAN'
  const needsProofDecision =
    isOwner && order.proof && order.proof.verificationStatus === 'UNVERIFIED'
  const proofWarning = getProofVisionWarning(order.proof)
  const hasFlaggedProof =
    !locked &&
    order.proof &&
    (order.proof.verificationStatus === 'REJECTED' ||
      proofWarning?.kind === 'BUKAN_STRUK' ||
      proofWarning?.kind === 'NOMINAL_BEDA')
  const deliveryFee = order.deliveryFee ?? 0
  const subtotal = order.subtotal ?? (order.totalAmount ?? 0) - deliveryFee

  const primaryAction =
    order.status === 'BARU'
      ? { label: 'Konfirmasi pesanan', run: () => runStatus('DIKONFIRMASI', 'Pesanan dikonfirmasi.') }
      : order.status === 'DIKONFIRMASI'
        ? { label: 'Mulai proses', run: () => runStatus('DIPROSES', 'Pesanan mulai diproses.') }
        : order.status === 'DIPROSES'
          ? {
              label: 'Selesaikan dan buat transaksi',
              run: () => {
                setCompleteForm({
                  paymentMethod: order.paymentMethod ?? 'TUNAI',
                  markPaid: order.paymentStatus === 'LUNAS',
                  notes: '',
                })
                setCompleteOpen(true)
              },
            }
          : null

  return (
    <div className="space-y-6">
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link to="/dashboard/pesanan">
            <ArrowLeft aria-hidden="true" />
            Semua pesanan
          </Link>
        </Button>

        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-[20px] font-medium tracking-tight text-ink">
                {order.orderNumber}
              </h1>
              <OrderStatusBadge status={order.status} />
              <PaymentStatusBadge status={order.paymentStatus} />
              <FulfillmentBadge type={order.fulfillmentType} />
              <OrderSourceBadge source={order.source} />
            </div>
            <p className="mt-2 text-[12.5px] text-muted">
              Dibuat {formatDateTime(order.createdAt)}
              {order.customerName ? ` oleh ${order.customerName}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {primaryAction ? (
              <Button onClick={primaryAction.run} loading={busy === 'status'}>
                {primaryAction.label}
              </Button>
            ) : null}

            {order.convertedTransaction ? (
              <Button asChild variant="outline">
                <Link to={`/dashboard/transaksi/${order.convertedTransaction.id}`}>
                  <ReceiptText aria-hidden="true" />
                  Transaksi {order.convertedTransaction.transactionNumber}
                </Link>
              </Button>
            ) : null}

            <Button variant="outline" onClick={handleRepeat} loading={busy === 'repeat'}>
              <Repeat2 aria-hidden="true" />
              Pesan ulang
            </Button>

            {!locked ? (
              <>
                <Button variant="outline" onClick={() => setEditOpen(true)}>
                  <Pencil aria-hidden="true" />
                  Edit
                </Button>
                <Button variant="outline" onClick={() => setCancelOpen(true)}>
                  <XCircle aria-hidden="true" />
                  Batalkan
                </Button>
              </>
            ) : null}

            <Button
              variant="outline"
              className="text-red-600 hover:bg-red-50 hover:text-red-700"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 aria-hidden="true" />
              Hapus
            </Button>
          </div>
        </div>
      </div>

      {hasFlaggedProof ? (
        <Alert
          variant={
            order.proof?.verificationStatus === 'REJECTED' || proofWarning?.kind === 'BUKAN_STRUK'
              ? 'destructive'
              : 'warning'
          }
        >
          <AlertTitle>
            {order.proof?.verificationStatus === 'REJECTED'
              ? 'Bukti pembayaran sebelumnya telah ditolak'
              : `Peringatan Vision AI: ${proofWarning?.title}`}
          </AlertTitle>
          <AlertDescription>
            <p>{order.proof?.note}</p>
            <p className="mt-1 font-medium">
              Minta pelanggan mengirim ulang foto bukti transfer yang valid atau tolak bukti pada panel Pembayaran di kanan.
            </p>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1.15fr_.85fr]">
        <div className="space-y-6">
          <div className="border border-line bg-white">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="font-display text-[15px] text-ink">Rincian layanan</h2>
              <span className="label-mono text-[9px] text-muted">
                {order.items.length} item
              </span>
            </div>

            <ul>
              {order.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-baseline justify-between gap-4 border-b border-line px-5 py-3.5"
                >
                  <div className="min-w-0">
                    <p className="text-[13.5px] text-ink">{item.productNameSnapshot}</p>
                    <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                      {formatRupiah(item.unitPriceSnapshot ?? 0)} × {item.quantity}
                    </p>
                  </div>
                  <span className="font-mono text-[12.5px] tabular-nums text-ink">
                    {item.subtotal === null ? '-' : formatRupiah(item.subtotal)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="space-y-2 px-5 py-4 text-[12.5px]">
              <div className="flex justify-between text-muted">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatRupiah(subtotal)}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Ongkos kirim</span>
                <span className="font-mono tabular-nums">
                  {deliveryFee ? formatRupiah(deliveryFee) : 'Gratis'}
                </span>
              </div>
              <div className="flex justify-between border-t border-line pt-3 text-[14px] font-medium text-ink">
                <span>Total</span>
                <span className="font-mono tabular-nums">
                  {order.totalAmount === null ? '-' : formatRupiah(order.totalAmount)}
                </span>
              </div>
            </div>

            {order.convertedTransaction ? (
              <div className="border-t border-line bg-accent-soft/60 px-5 py-3 text-[12px] text-accent-dark">
                Sudah menjadi transaksi{' '}
                <Link
                  to={`/dashboard/transaksi/${order.convertedTransaction.id}`}
                  className="font-mono font-semibold underline decoration-brand-300 underline-offset-4"
                >
                  {order.convertedTransaction.transactionNumber}
                </Link>
                .
              </div>
            ) : null}
          </div>

          <div className="border border-line bg-white">
            <div className="border-b border-line px-5 py-4">
              <h2 className="font-display text-[15px] text-ink">Riwayat pesanan</h2>
            </div>
            <ol className="space-y-4 px-5 py-4">
              {order.events.map((event) => (
                <li key={event.id} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mt-1.5 size-2 shrink-0',
                      event.status === 'SELESAI' || event.status === 'BUKTI_DIVERIFIKASI'
                        ? 'bg-accent'
                        : event.status === 'DIBATALKAN' || event.status === 'BUKTI_DITOLAK'
                          ? 'bg-red-500'
                          : 'bg-line-strong',
                    )}
                  />
                  <div>
                    <p className="text-[12.5px] font-medium text-ink">
                      {eventLabel(event.status)}
                    </p>
                    {event.note ? (
                      <p className="mt-0.5 text-[11.5px] leading-5 text-muted">
                        {event.note}
                      </p>
                    ) : null}
                    <p className="mt-0.5 font-mono text-[10px] text-muted">
                      {formatDateTime(event.createdAt)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          {order.telegramMessages?.length ? (
            <div className="border border-line bg-white">
              <div className="flex items-center gap-2 border-b border-line px-5 py-4">
                <MessageCircle className="size-4 text-accent" strokeWidth={1.6} aria-hidden="true" />
                <h2 className="font-display text-[15px] text-ink">
                  Percakapan Telegram
                </h2>
              </div>
              <ul className="space-y-2 px-5 py-4">
                {order.telegramMessages.map((message) => (
                  <li
                    key={message.id}
                    className={cn(
                      'border p-3 text-[12.5px] leading-6',
                      message.direction === 'IN'
                        ? 'border-line bg-paper text-ink-soft'
                        : 'border-brand-200 bg-accent-soft/60 text-accent-dark',
                    )}
                  >
                    <p className="mb-1 font-mono text-[9.5px] text-muted">
                      {message.direction === 'IN' ? 'Pelanggan' : 'Depot'} ·{' '}
                      {formatDateTime(message.createdAt)}
                    </p>
                    <p className="whitespace-pre-wrap">{message.body || '(foto/lampiran)'}</p>
                    {message.mediaStorageKey ? (
                      <a
                        href={mediaUrl(`${endpoints.telegramMessages}/${message.id}/media`)}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-accent underline underline-offset-4"
                      >
                        <ExternalLink className="size-3" aria-hidden="true" />
                        Lihat foto lampiran
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {order.messages?.length ? (
            <div className="border border-line bg-white">
              <div className="flex items-center gap-2 border-b border-line px-5 py-4">
                <MessageCircle className="size-4 text-accent" strokeWidth={1.6} aria-hidden="true" />
                <h2 className="font-display text-[15px] text-ink">
                  Percakapan WhatsApp
                </h2>
              </div>
              <ul className="space-y-2 px-5 py-4">
                {order.messages.map((message) => (
                  <li
                    key={message.id}
                    className={cn(
                      'border p-3 text-[12.5px] leading-6',
                      message.direction === 'IN'
                        ? 'border-line bg-paper text-ink-soft'
                        : 'border-brand-200 bg-accent-soft/60 text-accent-dark',
                    )}
                  >
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
                      <p className="font-mono text-[9.5px] text-muted">
                        {message.direction === 'IN' ? 'Pelanggan' : 'Depot'} ·{' '}
                        {formatDateTime(message.createdAt)}
                      </p>
                      {message.classificationLabel ? (
                        <span className="inline-flex items-center gap-1 rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-medium text-brand-700 border border-brand-200">
                          <Sparkles className="size-2.5 text-brand-600" aria-hidden="true" />
                          AI: {message.classificationLabel.replace(/^rules:/, '')}
                          {message.classificationConfidence !== null && message.classificationConfidence !== undefined ? (
                            <span className="text-[9px] text-brand-500">
                              ({(Number(message.classificationConfidence) * 100).toFixed(0)}%)
                            </span>
                          ) : null}
                        </span>
                      ) : null}
                    </div>
                    <p className="whitespace-pre-wrap">{message.body || '(tanpa teks)'}</p>
                    {message.mediaStorageKey ? (
                      <a
                        href={mediaUrl(`${endpoints.whatsappMessages}/${message.id}/media`)}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-accent underline underline-offset-4"
                      >
                        <ExternalLink className="size-3" aria-hidden="true" />
                        Lihat lampiran
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="space-y-4">
          <div className="border border-line bg-white">
            <div className="border-b border-line px-5 py-4">
              <h2 className="font-display text-[15px] text-ink">Pelanggan</h2>
            </div>
            <div className="space-y-3 px-5 py-4 text-[12.5px]">
              <div className="flex justify-between gap-4">
                <span className="text-muted">Nama</span>
                <span className="text-right text-ink">{order.customerName || 'Tanpa nama'}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted">WhatsApp</span>
                <a
                  href={`https://wa.me/${String(order.customerPhone).replace(/\D/g, '').replace(/^0/, '62')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-ink underline decoration-line-strong underline-offset-4 hover:decoration-accent"
                >
                  <Phone className="size-3" aria-hidden="true" />
                  {order.customerPhone}
                </a>
              </div>
              {order.customerId ? (
                <div className="flex justify-between gap-4">
                  <span className="text-muted">Riwayat</span>
                  <Link
                    to={`/dashboard/pelanggan?customer=${order.customerId}`}
                    className="inline-flex items-center gap-1 font-medium text-ink hover:text-accent"
                  >
                    Buka pelanggan
                    <ArrowUpRight className="size-3" aria-hidden="true" />
                  </Link>
                </div>
              ) : null}
              {order.notes ? (
                <div className="border-t border-line pt-3">
                  <p className="label-mono text-[9px] text-muted">Catatan</p>
                  <p className="mt-1.5 leading-6 text-ink-soft">{order.notes}</p>
                </div>
              ) : null}
            </div>
          </div>

          <div className="border border-line bg-white">
            <div className="border-b border-line px-5 py-4">
              <h2 className="font-display text-[15px] text-ink">Penerimaan</h2>
            </div>
            <div className="space-y-3 px-5 py-4 text-[12.5px]">
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted">Metode</span>
                <FulfillmentBadge type={order.fulfillmentType} />
              </div>
              {order.scheduledAt ? (
                <div className="flex items-start justify-between gap-4">
                  <span className="text-muted">Jadwal</span>
                  <span className="flex items-center gap-1.5 text-right text-ink">
                    <Clock3 className="size-3" aria-hidden="true" />
                    {formatDateTime(order.scheduledAt)}
                  </span>
                </div>
              ) : (
                <div className="flex justify-between gap-4">
                  <span className="text-muted">Jadwal</span>
                  <span className="text-ink">
                    {order.fulfillmentType === 'DELIVERY' ? 'Secepatnya' : 'Datang ke depot'}
                  </span>
                </div>
              )}
              {order.address ? (
                <div className="border-t border-line pt-3">
                  <p className="label-mono text-[9px] text-muted">Alamat</p>
                  <p className="mt-1.5 leading-6 text-ink-soft">{order.address}</p>
                </div>
              ) : null}
            </div>
          </div>

          <div className="border border-line bg-white">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="font-display text-[15px] text-ink">Pembayaran</h2>
              <PaymentStatusBadge status={order.paymentStatus} />
            </div>

            <div className="space-y-3 px-5 py-4 text-[12.5px]">
              <div className="flex justify-between gap-4">
                <span className="text-muted">Metode</span>
                <span className="text-ink">
                  {order.paymentMethod === 'NON_TUNAI'
                    ? 'Non-tunai'
                    : order.paymentMethod === 'TUNAI'
                      ? 'Tunai'
                      : 'Belum ditentukan'}
                </span>
              </div>

              {order.payments?.length ? (
                <div className="space-y-2 border-t border-line pt-3">
                  <div className="flex items-center justify-between">
                    <p className="label-mono text-[9px] text-muted">QRIS SumoPod</p>
                    <span className="text-[10.5px] text-muted">
                      {order.payments.length} percobaan
                    </span>
                  </div>

                  {order.payments.map((payment) => (
                    <div
                      key={payment.id}
                      className="flex flex-wrap items-center justify-between gap-2"
                    >
                      <a
                        href={payment.paymentLinkUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-[11px] text-ink underline decoration-line-strong underline-offset-4 hover:decoration-accent"
                      >
                        {String(payment.providerPaymentId).slice(0, 14)}
                      </a>
                      <span className="text-[11px] text-muted">
                        {payment.status === 'PENDING'
                          ? 'Menunggu'
                          : payment.status === 'COMPLETED'
                            ? 'Berhasil'
                            : payment.status === 'FAILED'
                              ? 'Gagal'
                              : 'Kedaluwarsa'}
                        {payment.fee != null ? ` · biaya ${formatRupiah(payment.fee)}` : ''}
                      </span>
                    </div>
                  ))}

                  {order.paymentMethod === 'NON_TUNAI' &&
                  order.paymentStatus !== 'LUNAS' &&
                  !locked ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-2 w-full text-[11px]"
                      onClick={handleGenerateQris}
                      loading={busy === 'qris'}
                    >
                      <Wallet aria-hidden="true" />
                      Salin / buat ulang tautan QRIS
                    </Button>
                  ) : null}
                </div>
              ) : order.paymentMethod === 'NON_TUNAI' &&
                order.paymentStatus !== 'LUNAS' &&
                !locked ? (
                <div className="border-t border-line pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full text-[11px]"
                    onClick={handleGenerateQris}
                    loading={busy === 'qris'}
                  >
                    <Wallet aria-hidden="true" />
                    Buat tautan QRIS untuk pelanggan
                  </Button>
                </div>
              ) : null}

              {order.proof ? (
                <div className="space-y-2 border-t border-line pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="label-mono text-[9px] text-muted">Bukti transfer</p>
                    <span
                      className={cn(
                        'text-[11px] font-medium',
                        order.proof.verificationStatus === 'VERIFIED'
                          ? 'text-emerald-700'
                          : order.proof.verificationStatus === 'REJECTED' ||
                              proofWarning?.kind === 'BUKAN_STRUK'
                            ? 'text-red-700'
                            : proofWarning?.kind === 'NOMINAL_BEDA'
                              ? 'text-amber-700'
                              : 'text-muted',
                      )}
                    >
                      {order.proof.verificationStatus === 'VERIFIED'
                        ? 'Terverifikasi'
                        : order.proof.verificationStatus === 'REJECTED'
                          ? 'Ditolak'
                          : proofWarning?.kind === 'BUKAN_STRUK'
                            ? 'Tidak sesuai (Bukan struk)'
                            : proofWarning?.kind === 'NOMINAL_BEDA'
                              ? 'Perlu cek (Nominal beda)'
                              : 'Menunggu'}
                    </span>
                  </div>

                  <a
                    href={mediaUrl(`${endpoints.orders}/${order.id}/proof`)}
                    target="_blank"
                    rel="noreferrer"
                    className="block border border-line bg-paper p-1.5"
                  >
                    <img
                      src={mediaUrl(`${endpoints.orders}/${order.id}/proof`)}
                      alt={`Bukti pembayaran ${order.orderNumber}`}
                      className="max-h-52 w-full object-contain"
                      loading="lazy"
                    />
                  </a>

                  {order.proof.note ? (
                    <div
                      className={cn(
                        'border px-3 py-2 text-[11px] leading-5',
                        proofWarning?.kind === 'COCOK'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : proofWarning?.kind === 'BUKAN_STRUK'
                            ? 'border-red-300 bg-red-50 text-red-900'
                            : proofWarning?.kind === 'NOMINAL_BEDA'
                              ? 'border-amber-200 bg-amber-50 text-amber-900'
                              : 'border-line bg-paper text-muted',
                      )}
                    >
                      <span className="inline-flex items-center gap-1 font-medium">
                        {order.proof.note.startsWith('[Vision AI') ? (
                          <Sparkles className="size-3 shrink-0" aria-hidden="true" />
                        ) : null}
                        {order.proof.note.startsWith('[Vision AI') ? 'Hasil Vision AI' : 'Catatan'}
                      </span>
                      <p className="mt-0.5">{order.proof.note}</p>
                    </div>
                  ) : null}

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="w-full text-[11px]"
                    onClick={handleAnalyzeProof}
                    loading={busy === 'analyze'}
                  >
                    <Sparkles aria-hidden="true" />
                    {order.proof.note?.startsWith('[Vision AI')
                      ? 'Analisis ulang dengan Vision AI'
                      : 'Pindai bukti dengan Vision AI'}
                  </Button>

                  {needsProofDecision ? (
                    <div className="space-y-2 border-t border-line pt-3">
                      <Input
                        value={proofNote}
                        onChange={(event) => setProofNote(event.target.value)}
                        placeholder="Catatan verifikasi (opsional)"
                        aria-label="Catatan verifikasi bukti"
                      />
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          onClick={() => handleVerifyProof('VERIFIED')}
                          loading={busy === 'VERIFIED'}
                        >
                          <ShieldCheck aria-hidden="true" />
                          Verifikasi
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleVerifyProof('REJECTED')}
                          loading={busy === 'REJECTED'}
                        >
                          <XCircle aria-hidden="true" />
                          Tolak
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : order.paymentMethod === 'NON_TUNAI' ? (
                <p className="border-t border-line pt-3 text-[11.5px] leading-5 text-muted">
                  Pelanggan belum mengunggah bukti pembayaran.
                </p>
              ) : (
                <p className="border-t border-line pt-3 text-[11.5px] leading-5 text-muted">
                  Pembayaran tunai dikonfirmasi saat pesanan diselesaikan.
                </p>
              )}

              {order.paymentStatus !== 'LUNAS' && !locked ? (
                <p className="text-[11px] leading-5 text-muted">
                  Non-tunai tanpa bukti terverifikasi tetap bisa diselesaikan
                  dengan mencentang konfirmasi pembayaran saat menyelesaikan
                  pesanan.
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex items-start gap-2 border border-line bg-paper px-4 py-3 text-[11px] leading-5 text-muted">
            <UploadCloud className="mt-0.5 size-3.5 shrink-0 text-line-strong" aria-hidden="true" />
            Bukti pembayaran diunggah pelanggan dari halaman status pesanan.
          </div>
        </div>
      </div>

      {/* Dialog penyelesaian */}
      <Dialog open={completeOpen} onOpenChange={setCompleteOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Selesaikan pesanan</DialogTitle>
            <DialogDescription>
              Pesanan akan menjadi transaksi keuangan dan masuk laporan. Total
              mengikuti katalog ditambah ongkos kirim.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="complete-payment">Metode pembayaran</Label>
              <Select
                value={completeForm.paymentMethod || order.paymentMethod || 'TUNAI'}
                onValueChange={(value) =>
                  setCompleteForm((previous) => ({ ...previous, paymentMethod: value }))
                }
              >
                <SelectTrigger id="complete-payment">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHODS.map((method) => (
                    <SelectItem key={method.value} value={method.value}>
                      {method.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {(completeForm.paymentMethod || order.paymentMethod) === 'NON_TUNAI' &&
            order.paymentStatus !== 'LUNAS' ? (
              <label className="flex items-start gap-3 border border-line bg-paper p-3 text-[12px] leading-5 text-ink-soft">
                <Checkbox
                  checked={completeForm.markPaid}
                  onCheckedChange={(value) =>
                    setCompleteForm((previous) => ({ ...previous, markPaid: value === true }))
                  }
                />
                <span>
                  Pembayaran non-tunai sudah diterima petugas. Centang hanya bila
                  uang benar-benar sudah masuk.
                </span>
              </label>
            ) : null}

            <div className="space-y-2">
              <Label htmlFor="complete-notes">Catatan transaksi (opsional)</Label>
              <Textarea
                id="complete-notes"
                value={completeForm.notes}
                onChange={(event) =>
                  setCompleteForm((previous) => ({ ...previous, notes: event.target.value }))
                }
                rows={2}
                placeholder="Misalnya: diterima oleh kasir pagi"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCompleteOpen(false)}>
              Batal
            </Button>
            <Button onClick={handleComplete} loading={busy === 'complete'}>
              <CheckCircle2 aria-hidden="true" />
              Selesaikan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog pembatalan */}
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Batalkan pesanan</DialogTitle>
            <DialogDescription>
              Pembatalan tidak membuat transaksi. Alasan akan tersimpan pada
              riwayat pesanan.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="cancel-reason">Alasan pembatalan</Label>
            <Textarea
              id="cancel-reason"
              value={cancelReason}
              onChange={(event) => setCancelReason(event.target.value)}
              rows={3}
              placeholder="Misalnya: pelanggan membatalkan lewat WhatsApp"
            />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>
              Kembali
            </Button>
            <Button variant="destructive" onClick={handleCancel} loading={busy === 'cancel'}>
              Batalkan pesanan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RecordEditDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        mode="order"
        record={order}
        onSaved={() => resource.reload()}
      />

      <ConfirmDeleteDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!deleting) setDeleteOpen(open)
        }}
        title={`Hapus pesanan ${order?.orderNumber || ''}?`}
        description="Pesanan beserta rincian dan bukti pembayarannya akan dihapus permanen. Tindakan ini tidak dapat dibatalkan."
        loading={deleting}
        onConfirm={async () => {
          setDeleting(true)
          try {
            await api.delete(`${endpoints.orders}/${id}`)
            toast.success(`Pesanan ${order?.orderNumber || ''} dihapus.`)
            setDeleteOpen(false)
            navigate('/dashboard/pesanan', { replace: true })
          } catch (caught) {
            toast.error(caught?.message || 'Gagal menghapus pesanan.')
          } finally {
            setDeleting(false)
          }
        }}
      />
    </div>
  )
}
