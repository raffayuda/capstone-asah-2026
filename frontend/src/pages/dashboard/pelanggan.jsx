import {
  ArrowUpRight,
  CalendarClock,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  UserRound,
  Users,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'

import { PageHeader } from '@/components/page-header'
import { Pagination } from '@/components/pagination'
import { AsyncBoundary, EmptyState } from '@/components/state-blocks'
import { OrderStatusBadge } from '@/components/status-badges'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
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
import { SUBSCRIPTION_INTERVALS } from '@/lib/constants'
import { formatDate, formatDateTime, formatRupiah } from '@/lib/format'
import { cn } from '@/lib/utils'

const PAGE_SIZE = 20

function SubscriptionRow({ subscription, onChanged }) {
  const [busy, setBusy] = useState('')

  async function toggle() {
    setBusy('toggle')
    try {
      await api.patch(`${endpoints.subscriptions}/${subscription.id}`, {
        isActive: !subscription.isActive,
      })
      toast.success(subscription.isActive ? 'Langganan dijeda.' : 'Langganan diaktifkan.')
      onChanged()
    } catch (caught) {
      toast.error(caught?.message || 'Gagal mengubah langganan.')
    } finally {
      setBusy('')
    }
  }

  async function run() {
    setBusy('run')
    try {
      const response = await api.post(`${endpoints.subscriptions}/${subscription.id}/run`)
      toast.success(`Pesanan ${response?.data?.order?.orderNumber ?? ''} dibuat dari langganan.`)
      onChanged()
    } catch (caught) {
      toast.error(caught?.message || 'Gagal membuat pesanan dari langganan.')
    } finally {
      setBusy('')
    }
  }

  return (
    <TableRow>
      <TableCell>
        <p className="text-[12.5px] font-medium text-ink">
          {subscription.customer?.name || 'Tanpa nama'}
        </p>
        <p className="text-[11px] text-muted">{subscription.customer?.phone}</p>
      </TableCell>
      <TableCell>
        <p className="text-[12.5px] text-ink">{subscription.product?.name}</p>
        <p className="text-[11px] text-muted">
          {subscription.quantity} × {formatRupiah(subscription.product?.price ?? 0)}
        </p>
      </TableCell>
      <TableCell>
        <p className="text-[12.5px] text-ink">{formatDate(subscription.nextRunAt)}</p>
        <p className="text-[11px] text-muted">Setiap {subscription.intervalDays} hari</p>
      </TableCell>
      <TableCell>
        <span
          className={cn(
            'inline-flex border px-2 py-0.5 font-mono text-[9px] tracking-[0.08em] uppercase',
            subscription.isActive
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-line bg-mist text-muted',
          )}
        >
          {subscription.isActive ? 'Aktif' : 'Dijeda'}
        </span>
      </TableCell>
      <TableCell className="text-right">
        <div className="flex justify-end gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={run}
            loading={busy === 'run'}
            disabled={!subscription.isActive}
          >
            <Play aria-hidden="true" />
            Buat pesanan
          </Button>
          <Button size="sm" variant="ghost" onClick={toggle} loading={busy === 'toggle'}>
            {subscription.isActive ? (
              <Pause aria-hidden="true" />
            ) : (
              <CalendarClock aria-hidden="true" />
            )}
            {subscription.isActive ? 'Jeda' : 'Aktifkan'}
          </Button>
        </div>
      </TableCell>
    </TableRow>
  )
}

export function Pelanggan() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [tab, setTab] = useState('pelanggan')
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState({
    customerId: '',
    productId: '',
    quantity: '1',
    intervalDays: '7',
    address: '',
    notes: '',
  })
  const [creating, setCreating] = useState(false)

  const selectedCustomerId = searchParams.get('customer')

  const customers = useApiResource(
    ({ signal }) =>
      api.get(endpoints.customers, {
        signal,
        params: { page, pageSize: PAGE_SIZE, search: search || undefined },
      }),
    [page, search],
  )

  const subscriptions = useApiResource(({ signal }) =>
    api.get(endpoints.subscriptions, { signal }),
  )

  const detail = useApiResource(
    ({ signal }) => api.get(`${endpoints.customers}/${selectedCustomerId}`, { signal }),
    [selectedCustomerId],
    { enabled: Boolean(selectedCustomerId) },
  )

  const customerOptions = useApiResource(({ signal }) =>
    api.get(endpoints.customers, { signal, params: { pageSize: 100 } }),
  )

  const products = useApiResource(({ signal }) => api.get(endpoints.products, { signal }))

  const customerItems = pickItems(customers.data)
  const customerMeta = customers.data?.data?.meta ?? { page: 1, total: 0, pageSize: PAGE_SIZE }
  const subscriptionItems = pickItems(subscriptions.data)
  const detailCustomer = detail.data?.data ?? null

  function submitSearch(event) {
    event.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  async function handleCreateSubscription() {
    if (!createForm.customerId || !createForm.productId) {
      toast.error('Pilih pelanggan dan layanan.')
      return
    }

    setCreating(true)
    try {
      await api.post(endpoints.subscriptions, {
        customerId: createForm.customerId,
        productId: createForm.productId,
        quantity: Number(createForm.quantity) || 1,
        intervalDays: Number(createForm.intervalDays) || 7,
        address: createForm.address.trim() || undefined,
        notes: createForm.notes.trim() || undefined,
      })
      toast.success('Langganan dibuat.')
      setCreateOpen(false)
      setCreateForm({
        customerId: '',
        productId: '',
        quantity: '1',
        intervalDays: '7',
        address: '',
        notes: '',
      })
      await subscriptions.reload()
    } catch (caught) {
      toast.error(caught?.message || 'Gagal membuat langganan.')
    } finally {
      setCreating(false)
    }
  }

  async function handleRepeatLastOrder() {
    const lastOrder = detailCustomer?.orders?.[0]
    if (!lastOrder) {
      toast.error('Pelanggan ini belum memiliki pesanan.')
      return
    }

    try {
      const response = await api.post(`${endpoints.orders}/${lastOrder.id}/repeat`)
      toast.success(`Pesanan ${response?.data?.orderNumber ?? ''} dibuat.`)
      navigate(`/dashboard/pesanan/${response.data.id}`)
    } catch (caught) {
      toast.error(caught?.message || 'Gagal membuat pesanan ulang.')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pelanggan dan langganan"
        description="Riwayat pembelian per nomor WhatsApp, pesanan ulang, dan langganan rutin."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={customers.reload}>
              <RefreshCw aria-hidden="true" />
              Muat ulang
            </Button>
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus aria-hidden="true" />
              Buat langganan
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap gap-1.5">
        {[
          { value: 'pelanggan', label: 'Pelanggan', count: customerMeta.total },
          { value: 'langganan', label: 'Langganan', count: subscriptionItems.length },
        ].map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => setTab(option.value)}
            className={cn(
              'inline-flex h-9 items-center gap-2 border px-3 text-[12px] font-medium transition-colors',
              tab === option.value
                ? 'border-ink bg-ink text-white'
                : 'border-line bg-white text-ink-soft hover:border-line-strong hover:bg-mist',
            )}
          >
            {option.label}
            <span
              className={cn(
                'font-mono text-[10px]',
                tab === option.value ? 'text-white/70' : 'text-muted',
              )}
            >
              {option.count}
            </span>
          </button>
        ))}
      </div>

      {tab === 'pelanggan' ? (
        <Card>
          <CardContent className="space-y-4 p-0">
            <form onSubmit={submitSearch} className="flex gap-2 p-4">
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Cari nama atau nomor WhatsApp"
                aria-label="Cari pelanggan"
              />
              <Button type="submit" variant="outline" aria-label="Cari">
                <Search aria-hidden="true" />
              </Button>
            </form>

            <AsyncBoundary
              loading={customers.loading}
              error={customers.error}
              onRetry={customers.reload}
              isEmpty={customerItems.length === 0}
              loadingRows={4}
              emptyState={
                <div className="p-4">
                  <EmptyState
                    icon={Users}
                    title="Belum ada pelanggan"
                    description="Pelanggan tercatat otomatis dari pesanan pertama yang masuk lewat web atau WhatsApp."
                  />
                </div>
              }
            >
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Pelanggan</TableHead>
                      <TableHead>Pesanan</TableHead>
                      <TableHead className="hidden md:table-cell">Belanja selesai</TableHead>
                      <TableHead className="hidden lg:table-cell">Pesanan terakhir</TableHead>
                      <TableHead className="text-right">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {customerItems.map((customer) => (
                      <TableRow key={customer.id}>
                        <TableCell>
                          <p className="text-[13px] font-medium text-ink">
                            {customer.name || 'Tanpa nama'}
                          </p>
                          <p className="text-[11.5px] text-muted">{customer.phone}</p>
                        </TableCell>
                        <TableCell>
                          <p className="font-mono text-[12px] text-ink">
                            {customer.completedOrders}
                            <span className="text-muted"> / {customer._count.orders}</span>
                          </p>
                          <p className="text-[10.5px] text-muted">selesai / total</p>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          <span className="font-mono text-[12px] tabular-nums text-ink">
                            {formatRupiah(customer.totalSpent)}
                          </span>
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                          {customer.lastOrder ? (
                            <>
                              <p className="font-mono text-[11px] text-ink">
                                {customer.lastOrder.orderNumber}
                              </p>
                              <p className="text-[10.5px] text-muted">
                                {formatDate(customer.lastOrder.createdAt)}
                              </p>
                            </>
                          ) : (
                            <span className="text-[11px] text-muted">-</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setSearchParams({ customer: customer.id })}
                          >
                            Lihat
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <Pagination
                page={customerMeta.page ?? page}
                pageSize={customerMeta.pageSize ?? PAGE_SIZE}
                total={customerMeta.total ?? 0}
                onPageChange={setPage}
              />
            </AsyncBoundary>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <AsyncBoundary
              loading={subscriptions.loading}
              error={subscriptions.error}
              onRetry={subscriptions.reload}
              isEmpty={subscriptionItems.length === 0}
              loadingRows={3}
              emptyState={
                <div className="p-4">
                  <EmptyState
                    icon={CalendarClock}
                    title="Belum ada langganan"
                    description="Pelanggan dapat mengaktifkan langganan dari halaman status pesanan, atau petugas membuatnya lewat tombol Buat langganan."
                  />
                </div>
              }
            >
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Pelanggan</TableHead>
                      <TableHead>Layanan</TableHead>
                      <TableHead>Jadwal berikutnya</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {subscriptionItems.map((subscription) => (
                      <SubscriptionRow
                        key={subscription.id}
                        subscription={subscription}
                        onChanged={subscriptions.reload}
                      />
                    ))}
                  </TableBody>
                </Table>
              </div>
            </AsyncBoundary>
          </CardContent>
        </Card>
      )}

      {/* Detail pelanggan */}
      <Dialog
        open={Boolean(selectedCustomerId)}
        onOpenChange={(open) => {
          if (!open) setSearchParams({})
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{detailCustomer?.name || 'Detail pelanggan'}</DialogTitle>
            <DialogDescription>{detailCustomer?.phone}</DialogDescription>
          </DialogHeader>

          {detail.loading ? <p className="text-sm text-muted">Memuat data pelanggan...</p> : null}
          {detail.error ? <p className="text-sm text-red-700">{detail.error.message}</p> : null}

          {detailCustomer ? (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="border border-line bg-paper p-3">
                  <p className="label-mono text-[9px] text-muted">Total pesanan</p>
                  <p className="mt-1 font-display text-[20px] text-ink">
                    {detailCustomer.orders.length}
                  </p>
                </div>
                <div className="border border-line bg-paper p-3">
                  <p className="label-mono text-[9px] text-muted">Langganan</p>
                  <p className="mt-1 font-display text-[20px] text-ink">
                    {detailCustomer.subscriptions.length}
                  </p>
                </div>
                <div className="border border-line bg-paper p-3">
                  <p className="label-mono text-[9px] text-muted">Alamat</p>
                  <p className="mt-1 text-[11.5px] leading-5 text-ink-soft">
                    {detailCustomer.address || 'Belum diisi'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={handleRepeatLastOrder}>
                  <ArrowUpRight aria-hidden="true" />
                  Pesan ulang terakhir
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <a
                    href={`https://wa.me/${String(detailCustomer.phone).replace(/\D/g, '').replace(/^0/, '62')}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Chat WhatsApp
                  </a>
                </Button>
              </div>

              <div>
                <p className="mb-2 font-display text-[14px] text-ink">
                  Riwayat pesanan
                </p>
                <div className="border border-line">
                  {detailCustomer.orders.length === 0 ? (
                    <p className="px-4 py-6 text-[12px] text-muted">
                      Belum ada pesanan.
                    </p>
                  ) : (
                    <ul>
                      {detailCustomer.orders.map((order) => (
                        <li
                          key={order.id}
                          className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 last:border-b-0"
                        >
                          <div>
                            <Link
                              to={`/dashboard/pesanan/${order.id}`}
                              className="font-mono text-[11.5px] font-medium text-ink hover:text-accent"
                            >
                              {order.orderNumber}
                            </Link>
                            <p className="text-[10.5px] text-muted">
                              {formatDateTime(order.createdAt)}
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-[11.5px] tabular-nums text-ink">
                              {order.totalAmount === null ? '-' : formatRupiah(order.totalAmount)}
                            </span>
                            <OrderStatusBadge status={order.status} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div>
                <p className="mb-2 font-display text-[14px] text-ink">Langganan</p>
                {detailCustomer.subscriptions.length === 0 ? (
                  <p className="border border-dashed border-line px-4 py-4 text-[12px] text-muted">
                    Belum ada langganan.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {detailCustomer.subscriptions.map((subscription) => (
                      <li
                        key={subscription.id}
                        className="flex flex-wrap items-center justify-between gap-2 border border-line px-4 py-3"
                      >
                        <div>
                          <p className="text-[12.5px] text-ink">
                            {subscription.product?.name} · {subscription.quantity} unit
                          </p>
                          <p className="text-[10.5px] text-muted">
                            Setiap {subscription.intervalDays} hari · berikutnya{' '}
                            {formatDate(subscription.nextRunAt)}
                          </p>
                        </div>
                        <span className="label-mono text-[9px] text-muted">
                          {subscription.isActive ? 'Aktif' : 'Dijeda'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Buat langganan */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Buat langganan</DialogTitle>
            <DialogDescription>
              Langganan tidak membuat pesanan otomatis. Petugas menekan Buat
              pesanan saat jatuh tempo agar stok dan jadwal dikonfirmasi.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label>Pelanggan</Label>
              <Select
                value={createForm.customerId || undefined}
                onValueChange={(value) =>
                  setCreateForm((previous) => ({ ...previous, customerId: value }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Pilih pelanggan" />
                </SelectTrigger>
                <SelectContent>
                  {pickItems(customerOptions.data).map((customer) => (
                    <SelectItem key={customer.id} value={customer.id}>
                      {customer.name || customer.phone} · {customer.phone}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label>Layanan</Label>
              <Select
                value={createForm.productId || undefined}
                onValueChange={(value) =>
                  setCreateForm((previous) => ({ ...previous, productId: value }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Pilih layanan" />
                </SelectTrigger>
                <SelectContent>
                  {pickItems(products.data).map((product) => (
                    <SelectItem key={product.id} value={product.id}>
                      {product.name} · {formatRupiah(product.price)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="sub-qty">Jumlah</Label>
              <Input
                id="sub-qty"
                type="number"
                min="1"
                value={createForm.quantity}
                onChange={(event) =>
                  setCreateForm((previous) => ({ ...previous, quantity: event.target.value }))
                }
              />
            </div>

            <div className="space-y-2">
              <Label>Interval</Label>
              <Select
                value={createForm.intervalDays}
                onValueChange={(value) =>
                  setCreateForm((previous) => ({ ...previous, intervalDays: value }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SUBSCRIPTION_INTERVALS.map((option) => (
                    <SelectItem key={option.value} value={String(option.value)}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="sub-address">Alamat (opsional)</Label>
              <Input
                id="sub-address"
                value={createForm.address}
                onChange={(event) =>
                  setCreateForm((previous) => ({ ...previous, address: event.target.value }))
                }
                placeholder="Kosongkan untuk memakai alamat pelanggan"
              />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="sub-notes">Catatan (opsional)</Label>
              <Textarea
                id="sub-notes"
                value={createForm.notes}
                onChange={(event) =>
                  setCreateForm((previous) => ({ ...previous, notes: event.target.value }))
                }
                rows={2}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button onClick={handleCreateSubscription} loading={creating}>
              <UserRound aria-hidden="true" />
              Simpan langganan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
