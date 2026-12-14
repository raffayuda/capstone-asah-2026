import { Eye, Pencil, PlusCircle, Receipt, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'

import { ConfirmDeleteDialog, RecordEditDialog } from '@/components/record-crud-dialogs'
import { PageHeader } from '@/components/page-header'
import { Pagination } from '@/components/pagination'
import {
  PaymentMethodBadge,
  TransactionStatusBadge,
  VerificationStatusBadge,
} from '@/components/status-badges'
import { AsyncBoundary, EmptyState } from '@/components/state-blocks'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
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
import { api, endpoints, pickItems } from '@/lib/api'
import { useAuth } from '@/context/auth-context'
import { useApiResource } from '@/hooks/useApiResource'
import { PAYMENT_METHODS, TRANSACTION_STATUSES } from '@/lib/constants'
import { formatDateTime, formatRupiah, toInputDate } from '@/lib/format'

const PAGE_SIZE = 10
const ALL = 'ALL'

const defaultFilters = {
  search: '',
  from: '',
  to: '',
  paymentMethod: ALL,
  status: ALL,
}

export function TransaksiList() {
  const { isOwner } = useAuth()
  const [filters, setFilters] = useState(defaultFilters)
  const [page, setPage] = useState(1)
  const [editingTx, setEditingTx] = useState(null)
  const [deletingTx, setDeletingTx] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const cashiers = useApiResource(
    ({ signal }) =>
      isOwner
        ? api.get(endpoints.users, { params: { pageSize: 100 }, signal })
        : Promise.resolve({ data: [] }),
    [isOwner],
  )

  const transactions = useApiResource(
    ({ signal }) =>
      api.get(endpoints.transactions, {
        params: {
          page,
          pageSize: PAGE_SIZE,
          search: filters.search || undefined,
          from: filters.from || undefined,
          to: filters.to || undefined,
          paymentMethod:
            filters.paymentMethod === ALL ? undefined : filters.paymentMethod,
          status: filters.status === ALL ? undefined : filters.status,
          cashierId: filters.cashierId || undefined,
        },
        signal,
      }),
    [page, filters],
  )

  const items = transactions.data?.data?.items ?? []
  const meta = transactions.data?.data?.meta ?? { total: 0 }
  const cashierOptions = pickItems(cashiers.data)

  function updateFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value }))
    setPage(1)
  }

  function resetFilters() {
    setFilters(defaultFilters)
    setPage(1)
  }

  const isFiltered = Object.values(filters).some(
    (value) => value && value !== ALL,
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transaksi"
        description="Cari, filter, dan telusuri riwayat transaksi depot."
        actions={
          <Button asChild>
            <Link to="/dashboard/transaksi/baru">
              <PlusCircle aria-hidden="true" />
              Transaksi Baru
            </Link>
          </Button>
        }
      />

      <Card>
        <CardContent className="space-y-4 p-5">
          <div className="grid gap-4 lg:grid-cols-4">
            <div className="space-y-2 lg:col-span-2">
              <Label htmlFor="search">Cari transaksi atau pelanggan</Label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <Input
                  id="search"
                  value={filters.search}
                  onChange={(event) => updateFilter('search', event.target.value)}
                  placeholder="Contoh: TRX-2026... atau Pak Rohman"
                  className="pl-9"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="from">Dari tanggal</Label>
              <Input
                id="from"
                type="date"
                value={filters.from}
                max={filters.to || toInputDate()}
                onChange={(event) => updateFilter('from', event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="to">Sampai tanggal</Label>
              <Input
                id="to"
                type="date"
                value={filters.to}
                min={filters.from || undefined}
                onChange={(event) => updateFilter('to', event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label>Metode pembayaran</Label>
              <Select
                value={filters.paymentMethod}
                onValueChange={(value) => updateFilter('paymentMethod', value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Semua" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Semua</SelectItem>
                  {PAYMENT_METHODS.map((method) => (
                    <SelectItem key={method.value} value={method.value}>
                      {method.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Status</Label>
              <Select
                value={filters.status}
                onValueChange={(value) => updateFilter('status', value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Semua" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Semua</SelectItem>
                  {TRANSACTION_STATUSES.map((status) => (
                    <SelectItem key={status.value} value={status.value}>
                      {status.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {isOwner && (
              <div className="space-y-2">
                <Label>Petugas</Label>
                <Select
                  value={filters.cashierId || ALL}
                  onValueChange={(value) =>
                    updateFilter('cashierId', value === ALL ? '' : value)
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Semua petugas" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>Semua petugas</SelectItem>
                    {cashierOptions.map((user) => (
                      <SelectItem key={user.id} value={user.id}>
                        {user.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="flex items-end">
              <Button variant="ghost" onClick={resetFilters} disabled={!isFiltered}>
                Reset filter
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <AsyncBoundary
          loading={transactions.loading}
          error={transactions.error}
          onRetry={transactions.reload}
          isEmpty={items.length === 0}
          loadingRows={5}
          emptyState={
            <div className="p-5">
              <EmptyState
                icon={Receipt}
                title={isFiltered ? 'Tidak ada transaksi yang cocok' : 'Belum ada transaksi'}
                description={
                  isFiltered
                    ? 'Coba ubah kata kunci atau rentang tanggal filter.'
                    : 'Transaksi yang dicatat akan tampil pada daftar ini.'
                }
                action={
                  isFiltered ? (
                    <Button variant="outline" onClick={resetFilters}>
                      Reset filter
                    </Button>
                  ) : (
                    <Button asChild>
                      <Link to="/dashboard/transaksi/baru">Catat Transaksi</Link>
                    </Button>
                  )
                }
              />
            </div>
          }
        >
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nomor Transaksi</TableHead>
                  <TableHead>Waktu</TableHead>
                  <TableHead>Pelanggan</TableHead>
                  <TableHead className="hidden xl:table-cell">Petugas</TableHead>
                  <TableHead>Pembayaran</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Bukti</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((transaction) => (
                  <TableRow key={transaction.id}>
                    <TableCell className="whitespace-nowrap font-medium text-slate-900">
                      <Link
                        to={`/dashboard/transaksi/${transaction.id}`}
                        className="hover:text-brand-600 hover:underline"
                      >
                        {transaction.transactionNumber}
                      </Link>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-slate-500">
                      {formatDateTime(transaction.transactionAt)}
                    </TableCell>
                    <TableCell className="text-slate-600">
                      <p className="font-medium text-slate-800">
                        {transaction.customerName || '-'}
                      </p>
                      {(transaction.customerPhone || transaction.fulfillmentType === 'DELIVERY') && (
                        <p className="text-xs text-slate-400">
                          {[
                            transaction.customerPhone,
                            transaction.fulfillmentType === 'DELIVERY' ? 'Diantar' : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="hidden xl:table-cell text-slate-600">
                      {transaction.cashier?.name || '-'}
                    </TableCell>
                    <TableCell>
                      <PaymentMethodBadge method={transaction.paymentMethod} />
                    </TableCell>
                    <TableCell>
                      <TransactionStatusBadge status={transaction.status} />
                    </TableCell>
                    <TableCell>
                      <VerificationStatusBadge
                        status={(transaction.proof || transaction.paymentProof)?.verificationStatus}
                      />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right font-semibold text-slate-900">
                      {formatRupiah(transaction.totalAmount)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <Button
                          asChild
                          size="icon"
                          variant="outline"
                          className="h-8 w-8"
                          title="Lihat detail transaksi"
                        >
                          <Link
                            to={`/dashboard/transaksi/${transaction.id}`}
                            aria-label={`Detail ${transaction.transactionNumber}`}
                          >
                            <Eye className="size-3.5" aria-hidden="true" />
                          </Link>
                        </Button>
                        {transaction.status === 'SELESAI' && (
                          <Button
                            size="icon"
                            variant="outline"
                            className="h-8 w-8"
                            title="Edit transaksi"
                            aria-label={`Edit ${transaction.transactionNumber}`}
                            onClick={() => setEditingTx(transaction)}
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                          </Button>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700"
                          title="Hapus transaksi"
                          aria-label={`Hapus ${transaction.transactionNumber}`}
                          onClick={() => setDeletingTx(transaction)}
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
            page={page}
            pageSize={PAGE_SIZE}
            total={meta.total ?? 0}
            onPageChange={setPage}
          />
        </AsyncBoundary>
      </Card>

      <RecordEditDialog
        open={Boolean(editingTx)}
        onOpenChange={(open) => {
          if (!open) setEditingTx(null)
        }}
        mode="transaction"
        record={editingTx}
        onSaved={() => transactions.reload()}
      />

      <ConfirmDeleteDialog
        open={Boolean(deletingTx)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeletingTx(null)
        }}
        title={`Hapus transaksi ${deletingTx?.transactionNumber || ''}?`}
        description="Transaksi yang dihapus akan hilang dari daftar dan laporan pemasukan. Tindakan ini tidak dapat dibatalkan."
        loading={deleting}
        onConfirm={async () => {
          if (!deletingTx?.id) return
          setDeleting(true)
          try {
            await api.delete(`${endpoints.transactions}/${deletingTx.id}`)
            toast.success(`Transaksi ${deletingTx.transactionNumber} dihapus.`)
            setDeletingTx(null)
            transactions.reload()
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