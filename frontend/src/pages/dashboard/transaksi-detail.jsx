import {
  Ban,
  Download,
  FileImage,
  Pencil,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'

import { ConfirmDeleteDialog, RecordEditDialog } from '@/components/record-crud-dialogs'
import { PageHeader } from '@/components/page-header'
import {
  PaymentMethodBadge,
  TransactionStatusBadge,
  VerificationStatusBadge,
} from '@/components/status-badges'
import { AsyncBoundary } from '@/components/state-blocks'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { api, endpoints, isRequestCanceled } from '@/lib/api'
import { useAuth } from '@/context/auth-context'
import { useApiResource } from '@/hooks/useApiResource'
import {
  ACCEPTED_PAYMENT_PROOF_TYPES,
  MAX_PAYMENT_PROOF_SIZE,
  VERIFICATION_STATUSES,
} from '@/lib/constants'
import { formatDateTime, formatRupiah } from '@/lib/format'

export function TransaksiDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { isOwner } = useAuth()

  const [proofUrl, setProofUrl] = useState(null)
  const [proofLoading, setProofLoading] = useState(false)
  const [proofError, setProofError] = useState(null)
  const [uploadError, setUploadError] = useState(null)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const [verification, setVerification] = useState(null)
  const [savingVerification, setSavingVerification] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const transaction = useApiResource(
    ({ signal }) => api.get(`${endpoints.transactions}/${id}`, { signal }),
    [id],
  )

  const data = transaction.data?.data ?? null
  const proof = data?.proof ?? data?.paymentProof ?? null

  useEffect(() => {
    let active = true
    let objectUrl = null
    const controller = new AbortController()

    async function loadProof() {
      if (!proof) return
      setProofLoading(true)
      setProofError(null)
      try {
        const blob = await api.blob(`${endpoints.transactions}/${id}/proof`, {
          signal: controller.signal,
        })
        if (!active) return
        objectUrl = URL.createObjectURL(blob)
        setProofUrl(objectUrl)
      } catch (error) {
        if (!active || isRequestCanceled(error)) return
        setProofError(error.message || 'Gagal memuat bukti pembayaran')
      } finally {
        if (active) setProofLoading(false)
      }
    }

    loadProof()

    return () => {
      active = false
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [id, proof])

  async function handleUpload(event) {
    const file = event.target.files?.[0]
    if (!file) return

    setUploadError(null)

    if (!ACCEPTED_PAYMENT_PROOF_TYPES.includes(file.type)) {
      setUploadError('Format berkas harus JPEG, PNG, atau WebP.')
      event.target.value = ''
      return
    }

    if (file.size > MAX_PAYMENT_PROOF_SIZE) {
      setUploadError('Ukuran berkas maksimal 5 MB.')
      event.target.value = ''
      return
    }

    const formData = new FormData()
    formData.append('proof', file)

    try {
      await api.upload(`${endpoints.transactions}/${id}/payment-proof`, formData)
      toast.success('Bukti pembayaran berhasil diunggah')
      transaction.reload()
    } catch (error) {
      setUploadError(error.message)
    } finally {
      event.target.value = ''
    }
  }

  async function handleCancel() {
    if (cancelReason.trim().length < 5) {
      toast.error('Alasan pembatalan minimal 5 karakter')
      return
    }

    setCancelling(true)
    try {
      await api.post(`${endpoints.transactions}/${id}/cancel`, {
        reason: cancelReason.trim(),
      })
      toast.success('Transaksi dibatalkan')
      setCancelReason('')
      transaction.reload()
    } catch (error) {
      toast.error(error.message)
    } finally {
      setCancelling(false)
    }
  }

  async function handleVerification() {
    if (!verification) return

    setSavingVerification(true)
    try {
      await api.patch(`${endpoints.transactions}/${id}/payment-verification`, {
        verificationStatus: verification,
      })
      toast.success('Status verifikasi diperbarui')
      transaction.reload()
    } catch (error) {
      toast.error(error.message)
    } finally {
      setSavingVerification(false)
    }
  }

  const canUploadProof = data?.status === 'SELESAI'

  return (
    <div className="space-y-6">
      <PageHeader
        title={data?.transactionNumber || 'Detail Transaksi'}
        description={
          data
            ? `Dicatat oleh ${data.cashier?.name || '-'} pada ${formatDateTime(data.transactionAt)}`
            : undefined
        }
        actions={
          <>
            <Button variant="outline" onClick={() => navigate('/dashboard/transaksi')}>
              Kembali
            </Button>
            {data?.status === 'SELESAI' && (
              <Button variant="outline" onClick={() => setEditOpen(true)}>
                <Pencil aria-hidden="true" />
                Edit Transaksi
              </Button>
            )}
            {data && (
              <Button
                variant="outline"
                className="text-red-600 hover:bg-red-50 hover:text-red-700"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 aria-hidden="true" />
                Hapus
              </Button>
            )}
            <Button asChild>
              <Link to="/dashboard/transaksi/baru">Transaksi Baru</Link>
            </Button>
          </>
        }
      />

      <AsyncBoundary
        loading={transaction.loading}
        error={transaction.error}
        onRetry={transaction.reload}
        loadingRows={3}
      >
        {data?.status === 'DIBATALKAN' && (
          <Alert variant="warning">
            <AlertTitle>Transaksi dibatalkan</AlertTitle>
            <AlertDescription>
              Alasan: {data.cancelReason || 'tidak dicatat'}, dibatalkan oleh{' '}
              {data.cancelledBy?.name || 'tidak diketahui'} pada{' '}
              {formatDateTime(data.cancelledAt)}. Transaksi ini tidak dihitung sebagai
              pemasukan.
            </AlertDescription>
          </Alert>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle>Item Transaksi</CardTitle>
                <CardDescription>
                  Harga satuan tersimpan sebagai snapshot saat transaksi dicatat.
                </CardDescription>
              </CardHeader>
              <CardContent className="px-0 pb-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Produk</TableHead>
                      <TableHead className="text-center">Qty</TableHead>
                      <TableHead className="text-right">Harga Satuan</TableHead>
                      <TableHead className="text-right">Subtotal</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(data?.items ?? []).map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-medium text-slate-900">
                          {item.productNameSnapshot}
                        </TableCell>
                        <TableCell className="text-center text-slate-600">
                          {item.quantity}
                        </TableCell>
                        <TableCell className="text-right text-slate-600">
                          {formatRupiah(item.unitPriceSnapshot)}
                        </TableCell>
                        <TableCell className="text-right font-semibold text-slate-900">
                          {formatRupiah(item.subtotal)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                <div className="flex items-center justify-between border-t border-slate-100 px-5 py-4">
                  <span className="font-semibold text-slate-900">Total Transaksi</span>
                  <span className="text-2xl font-extrabold text-brand-600">
                    {formatRupiah(data?.totalAmount)}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Bukti Pembayaran</CardTitle>
                <CardDescription>
                  Berkas disimpan secara privat dan hanya dapat dibuka oleh pengguna yang
                  berwenang.
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                {!proof && (
                  <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center">
                    <FileImage className="size-6 text-slate-300" aria-hidden="true" />
                    <p className="text-sm font-medium text-slate-700">
                      Belum ada bukti pembayaran
                    </p>
                    <p className="text-xs text-slate-500">
                      Bukti pembayaran opsional dan dapat diunggah setelah transaksi
                      disimpan.
                    </p>
                  </div>
                )}

                {proof && proofLoading && (
                  <p className="text-sm text-slate-500">Memuat bukti pembayaran…</p>
                )}

                {proof && proofError && (
                  <Alert variant="destructive">
                    <AlertDescription>{proofError}</AlertDescription>
                  </Alert>
                )}

                {proof && proofUrl && (
                  <figure className="space-y-3">
                    <img
                      src={proofUrl}
                      alt={`Bukti pembayaran transaksi ${data.transactionNumber}`}
                      className="max-h-96 w-full rounded-xl border border-slate-200 object-contain"
                    />
                    <figcaption className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span>
                        {proof.originalFileName} · diunggah{' '}
                        {formatDateTime(proof.uploadedAt)}
                      </span>
                      <a
                        href={proofUrl}
                        download={proof.originalFileName}
                        className="inline-flex items-center gap-1.5 font-medium text-brand-600 hover:underline"
                      >
                        <Download className="size-3.5" aria-hidden="true" />
                        Unduh
                      </a>
                    </figcaption>
                  </figure>
                )}

                {canUploadProof && (
                  <div className="space-y-2">
                    <Label htmlFor="proof-upload">
                      {proof ? 'Ganti bukti pembayaran' : 'Unggah bukti pembayaran'}
                    </Label>
                    <Input
                      id="proof-upload"
                      type="file"
                      accept={ACCEPTED_PAYMENT_PROOF_TYPES.join(',')}
                      onChange={handleUpload}
                    />
                    <p className="text-xs text-slate-500">
                      JPEG, PNG, atau WebP. Maksimal 5 MB.
                    </p>
                    {uploadError && (
                      <p className="text-xs text-red-600">{uploadError}</p>
                    )}
                  </div>
                )}

                {data?.paymentMethod === 'TUNAI' && !proof && (
                  <Alert variant="info">
                    <AlertDescription>
                      Bukti pembayaran untuk transaksi tunai bersifat opsional.
                    </AlertDescription>
                  </Alert>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Ringkasan</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="space-y-2">
                  <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    Status
                  </p>
                  <TransactionStatusBadge status={data?.status} />
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    Metode Pembayaran
                  </p>
                  <PaymentMethodBadge method={data?.paymentMethod} />
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    Status Verifikasi
                  </p>
                  <VerificationStatusBadge status={proof?.verificationStatus} />
                  <p className="text-xs text-slate-500">
                    Mengunggah bukti tidak otomatis berarti pembayaran terverifikasi.
                  </p>
                </div>

                {(data?.customerName || data?.customerPhone || data?.address || data?.fulfillmentType === 'DELIVERY') && (
                  <div className="space-y-2 border-b border-slate-100 pb-4">
                    <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                      Pelanggan & Penerimaan
                    </p>
                    {data.customerName && (
                      <p className="font-medium text-slate-900">{data.customerName}</p>
                    )}
                    {data.customerPhone && (
                      <p className="text-xs text-slate-600">{data.customerPhone}</p>
                    )}
                    <p className="text-xs text-slate-600">
                      {data.fulfillmentType === 'DELIVERY' ? 'Diantar' : 'Ambil di depot'}
                      {data.address ? ` · ${data.address}` : ''}
                    </p>
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    Catatan
                  </p>
                  <p className="text-slate-700">
                    {data?.notes || 'Tidak ada catatan.'}
                  </p>
                </div>
              </CardContent>
            </Card>

            {isOwner && proof && (
              <Card>
                <CardHeader>
                  <CardTitle>Verifikasi Pembayaran</CardTitle>
                  <CardDescription>
                    Hanya pemilik depot yang dapat mengubah status verifikasi.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-2">
                    <Label htmlFor="verification">Status verifikasi</Label>
                    <Select
                      value={verification ?? proof.verificationStatus}
                      onValueChange={setVerification}
                    >
                      <SelectTrigger id="verification">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {VERIFICATION_STATUSES.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <Button
                    className="w-full"
                    variant="secondary"
                    loading={savingVerification}
                    onClick={handleVerification}
                    disabled={
                      !verification || verification === proof.verificationStatus
                    }
                  >
                    <ShieldCheck aria-hidden="true" />
                    Simpan status verifikasi
                  </Button>
                </CardContent>
              </Card>
            )}

            {data?.status === 'SELESAI' && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" className="w-full">
                    <Ban aria-hidden="true" />
                    Batalkan Transaksi
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Batalkan transaksi ini?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Transaksi tidak dihapus permanen. Pembatalan dicatat beserta alasan
                      dan pelaku, serta transaksi dikeluarkan dari laporan pemasukan.
                    </AlertDialogDescription>
                  </AlertDialogHeader>

                  <div className="space-y-2">
                    <Label htmlFor="cancel-reason">Alasan pembatalan</Label>
                    <Textarea
                      id="cancel-reason"
                      value={cancelReason}
                      onChange={(event) => setCancelReason(event.target.value)}
                      placeholder="Contoh: pelanggan membatalkan pesanan"
                    />
                  </div>

                  <AlertDialogFooter>
                    <AlertDialogCancel>Batal</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={(event) => {
                        event.preventDefault()
                        handleCancel()
                      }}
                      disabled={cancelling}
                    >
                      <XCircle aria-hidden="true" />
                      Ya, batalkan
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </div>
        </div>
      </AsyncBoundary>

      <RecordEditDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        mode="transaction"
        record={data}
        onSaved={() => transaction.reload()}
      />

      <ConfirmDeleteDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!deleting) setDeleteOpen(open)
        }}
        title={`Hapus transaksi ${data?.transactionNumber || ''}?`}
        description="Transaksi yang dihapus akan hilang secara permanen beserta rinciannya dan dikeluarkan dari laporan pemasukan."
        loading={deleting}
        onConfirm={async () => {
          setDeleting(true)
          try {
            await api.delete(`${endpoints.transactions}/${id}`)
            toast.success(`Transaksi ${data?.transactionNumber || ''} dihapus.`)
            setDeleteOpen(false)
            navigate('/dashboard/transaksi', { replace: true })
          } catch (error) {
            toast.error(error?.message || 'Gagal menghapus transaksi.')
          } finally {
            setDeleting(false)
          }
        }}
      />
    </div>
  )
}