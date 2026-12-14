import { Eye, Inbox, Pencil, RefreshCw, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { ConfirmDeleteDialog, RecordEditDialog } from '@/components/record-crud-dialogs'
import { WhatsappBotBanner } from '@/components/bot-control-card'
import { PageHeader } from '@/components/page-header'
import { Pagination } from '@/components/pagination'
import { AsyncBoundary, EmptyState } from '@/components/state-blocks'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  FulfillmentBadge,
  OrderSourceBadge,
  OrderStatusBadge,
  PaymentStatusBadge,
} from '@/components/status-badges'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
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
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints, pickItems } from '@/lib/api'
import { ORDER_SOURCES, getProofVisionWarning } from '@/lib/constants'
import { formatDateTime, formatRupiah } from '@/lib/format'
import { cn } from '@/lib/utils'

const PAGE_SIZE = 10

const TABS = [
  { value: '', label: 'Aktif' },
  { value: 'BARU', label: 'Baru' },
  { value: 'DIKONFIRMASI', label: 'Dikonfirmasi' },
  { value: 'DIPROSES', label: 'Diproses' },
  { value: 'DIBATALKAN', label: 'Dibatalkan' },
]

export function Pesanan() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [source, setSource] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [editingOrder, setEditingOrder] = useState(null)
  const [deletingOrder, setDeletingOrder] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const orders = useApiResource(
    ({ signal }) =>
      api.get(endpoints.orders, {
        signal,
        params: {
          page,
          pageSize: PAGE_SIZE,
          status: status || undefined,
          source: source || undefined,
          search: search || undefined,
        },
      }),
    [page, status, source, search],
  )

  const summary = useApiResource(
    ({ signal }) => api.get(endpoints.ordersSummary, { signal }),
    [],
  )

  const items = pickItems(orders.data) ?? []
  const meta = orders.data?.data?.meta ?? { total: 0, pageSize: PAGE_SIZE, page: 1 }
  const counts = orders.data?.data?.counts ?? {}
  const flaggedProofCount = summary.data?.data?.flaggedProof ?? 0
  const totalAll = Object.values(counts).reduce((sum, value) => sum + value, 0)

  function handleSearch(event) {
    event.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  function changeTab(value) {
    setStatus(value)
    setPage(1)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pesanan"
        description="Antrean pesanan yang masih diproses atau belum lunas. Pesanan yang sudah lunas & selesai otomatis masuk ke Transaksi."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              orders.reload()
              summary.reload()
            }}
          >
            <RefreshCw aria-hidden="true" />
            Muat ulang
          </Button>
        }
      />

      <WhatsappBotBanner />

      {flaggedProofCount > 0 ? (
        <Alert variant="destructive">
          <AlertTitle>
            Ada {flaggedProofCount} bukti pembayaran tidak sesuai yang perlu segera diperiksa
          </AlertTitle>
          <AlertDescription>
            Vision AI mendeteksi foto yang diunggah pelanggan bukan struk pembayaran atau nominalnya tidak sesuai tagihan. Buka pesanan bertanda peringatan merah/kuning untuk menolak atau meminta bukti ulang.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-wrap gap-1.5">
        {TABS.map((tab) => {
          const count = tab.value ? (counts[tab.value] ?? 0) : totalAll
          const active = status === tab.value

          return (
            <button
              key={tab.value || 'all'}
              type="button"
              onClick={() => changeTab(tab.value)}
              className={cn(
                'inline-flex h-9 items-center gap-2 border px-3 text-[12px] font-medium transition-colors',
                active
                  ? 'border-ink bg-ink text-white'
                  : 'border-line bg-white text-ink-soft hover:border-line-strong hover:bg-mist',
              )}
            >
              {tab.label}
              {count > 0 ? (
                <span
                  className={cn(
                    'font-mono text-[10px]',
                    active ? 'text-white/70' : 'text-muted',
                  )}
                >
                  {count}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>

      <Card>
        <CardContent className="space-y-4 p-0">
          <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <form onSubmit={handleSearch} className="flex w-full max-w-sm gap-2">
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Cari nomor pesanan, nama, atau WhatsApp"
                aria-label="Cari pesanan"
              />
              <Button type="submit" variant="outline" aria-label="Cari">
                <Search aria-hidden="true" />
              </Button>
            </form>

            <div className="flex flex-wrap gap-2">
              <div className="w-full sm:w-40">
                <Select
                  value={source || 'ALL'}
                  onValueChange={(value) => {
                    setSource(value === 'ALL' ? '' : value)
                    setPage(1)
                  }}
                >
                  <SelectTrigger aria-label="Filter sumber pesanan">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Semua sumber</SelectItem>
                    {ORDER_SOURCES.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <AsyncBoundary
            loading={orders.loading}
            error={orders.error}
            onRetry={orders.reload}
            isEmpty={items.length === 0}
            loadingRows={4}
            emptyState={
              <div className="p-4">
                <EmptyState
                  icon={Inbox}
                  title="Belum ada pesanan di filter ini"
                  description="Pesanan dari halaman publik, WhatsApp, dan langganan akan tampil di sini. Buka halaman pesan publik untuk mencoba alurnya."
                  action={
                    <Button variant="outline" size="sm" asChild>
                      <a href="/pesan" target="_blank" rel="noreferrer">
                        Buka halaman pesan
                      </a>
                    </Button>
                  }
                />
              </div>
            }
          >
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Pesanan</TableHead>
                    <TableHead>Pelanggan</TableHead>
                    <TableHead className="hidden lg:table-cell">Penerimaan</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((order) => (
                    <TableRow
                      key={order.id}
                      className="cursor-pointer"
                      onClick={() => navigate(`/dashboard/pesanan/${order.id}`)}
                    >
                      <TableCell>
                        <p className="font-mono text-[11.5px] font-medium text-ink">
                          {order.orderNumber}
                        </p>
                        <p className="mt-1 text-[11px] text-muted">
                          {formatDateTime(order.createdAt)}
                        </p>
                        <div className="mt-1.5">
                          <OrderSourceBadge source={order.source} />
                        </div>
                      </TableCell>

                      <TableCell>
                        <p className="text-[13px] font-medium text-ink">
                          {order.customerName || 'Tanpa nama'}
                        </p>
                        <p className="text-[11.5px] text-muted">
                          {order.customerPhone || 'Tanpa no. HP'}
                        </p>
                        {(() => {
                          if (!order.proof || order.status === 'SELESAI' || order.status === 'DIBATALKAN') {
                            return null
                          }
                          const warning = getProofVisionWarning(order.proof)
                          if (order.proof.verificationStatus === 'REJECTED') {
                            return (
                              <p className="mt-1 text-[10.5px] font-semibold text-red-600">
                                ✕ Bukti pembayaran ditolak
                              </p>
                            )
                          }
                          if (order.proof.verificationStatus !== 'UNVERIFIED') return null
                          if (warning?.kind === 'BUKAN_STRUK') {
                            return (
                              <p className="mt-1 text-[10.5px] font-semibold text-red-600">
                                ⚠ {warning.shortLabel}
                              </p>
                            )
                          }
                          if (warning?.kind === 'NOMINAL_BEDA') {
                            return (
                              <p className="mt-1 text-[10.5px] font-medium text-amber-700">
                                ⚠ {warning.shortLabel}
                              </p>
                            )
                          }
                          if (warning?.kind === 'COCOK') {
                            return (
                              <p className="mt-1 text-[10.5px] font-medium text-emerald-700">
                                ✓ Struk cocok · perlu verifikasi
                              </p>
                            )
                          }
                          return (
                            <p className="mt-1 text-[10.5px] font-medium text-amber-700">
                              Bukti bayar perlu dicek
                            </p>
                          )
                        })()}
                      </TableCell>

                      <TableCell className="hidden lg:table-cell">
                        <FulfillmentBadge type={order.fulfillmentType} />
                        <p className="mt-1.5 text-[11px] text-muted">
                          {order.scheduledAt
                            ? formatDateTime(order.scheduledAt)
                            : order.fulfillmentType === 'DELIVERY'
                              ? 'Secepatnya'
                              : 'Datang ke depot'}
                        </p>
                      </TableCell>

                      <TableCell>
                        <span className="font-mono text-[12px] tabular-nums text-ink">
                          {order.totalAmount === null ? '-' : formatRupiah(order.totalAmount)}
                        </span>
                        <div className="mt-1.5">
                          <PaymentStatusBadge status={order.paymentStatus} />
                        </div>
                      </TableCell>

                      <TableCell>
                        <OrderStatusBadge status={order.status} />
                        <p className="mt-1.5 text-[11px] text-muted">
                          {order.items.length} layanan
                        </p>
                      </TableCell>

                      <TableCell className="text-right">
                        <div
                          className="inline-flex items-center justify-end gap-1"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => navigate(`/dashboard/pesanan/${order.id}`)}
                          >
                            <Eye className="size-3.5" aria-hidden="true" />
                            Detail
                          </Button>
                          {!order.convertedTransactionId &&
                            order.status !== 'SELESAI' &&
                            order.status !== 'DIBATALKAN' && (
                              <Button
                                size="sm"
                                variant="outline"
                                aria-label={`Edit ${order.orderNumber}`}
                                onClick={() => setEditingOrder(order)}
                              >
                                <Pencil className="size-3.5" aria-hidden="true" />
                                Edit
                              </Button>
                            )}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-red-600 hover:bg-red-50 hover:text-red-700"
                            aria-label={`Hapus ${order.orderNumber}`}
                            onClick={() => setDeletingOrder(order)}
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <Pagination
              page={meta.page ?? page}
              pageSize={meta.pageSize ?? PAGE_SIZE}
              total={meta.total ?? 0}
              onPageChange={setPage}
            />
          </AsyncBoundary>
        </CardContent>
      </Card>

      <RecordEditDialog
        open={Boolean(editingOrder)}
        onOpenChange={(open) => {
          if (!open) setEditingOrder(null)
        }}
        mode="order"
        record={editingOrder}
        onSaved={() => {
          orders.reload()
          summary.reload()
        }}
      />

      <ConfirmDeleteDialog
        open={Boolean(deletingOrder)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeletingOrder(null)
        }}
        title={`Hapus pesanan ${deletingOrder?.orderNumber || ''}?`}
        description="Pesanan beserta rincian dan bukti pembayarannya akan dihapus permanen. Tindakan ini tidak dapat dibatalkan."
        loading={deleting}
        onConfirm={async () => {
          if (!deletingOrder?.id) return
          setDeleting(true)
          try {
            await api.delete(`${endpoints.orders}/${deletingOrder.id}`)
            toast.success(`Pesanan ${deletingOrder.orderNumber} dihapus.`)
            setDeletingOrder(null)
            orders.reload()
            summary.reload()
          } catch (error) {
            toast.error(error?.message || 'Gagal menghapus pesanan.')
          } finally {
            setDeleting(false)
          }
        }}
      />
    </div>
  )
}
