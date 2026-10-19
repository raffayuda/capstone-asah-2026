import { Inbox, Search } from 'lucide-react'
import { useState } from 'react'

import { PageHeader } from '@/components/page-header'
import { Pagination } from '@/components/pagination'
import { AsyncBoundary, EmptyState } from '@/components/state-blocks'
import { OrderStatusBadge } from '@/components/status-badges'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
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
import { ORDER_STATUSES } from '@/lib/constants'
import { formatDateTime, formatRupiah } from '@/lib/format'
import { PesananDetail } from '@/pages/dashboard/pesanan-detail'

const PAGE_SIZE = 10

export function Pesanan() {
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [detailOpen, setDetailOpen] = useState(false)

  const statusResource = useApiResource(({ signal }) =>
    api.get(endpoints.whatsappStatus, { signal }),
  )

  const orders = useApiResource(
    ({ signal }) =>
      api.get(endpoints.whatsappOrders, {
        signal,
        params: { page, pageSize: PAGE_SIZE, status: status || undefined, search: search || undefined },
      }),
    [page, status, search],
  )

  const products = useApiResource(({ signal }) => api.get(endpoints.products, { signal }))

  const items = pickItems(orders.data)
  const meta = orders.data?.data?.meta ?? { total: 0, pageSize: PAGE_SIZE, page: 1 }
  const statusInfo = statusResource.data?.data ?? null
  const productList = pickItems(products.data)

  function handleSearch(event) {
    event.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  function handleStatusChange(value) {
    setStatus(value === 'ALL' ? '' : value)
    setPage(1)
  }

  function openDetail(order) {
    setSelectedId(order.id)
    setDetailOpen(true)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pesanan WhatsApp"
        description="Pesanan yang masuk dari chat WhatsApp. Periksa lalu jadikan transaksi."
        actions={
          statusInfo ? (
            <Badge variant={statusInfo.botEnabled ? 'success' : 'warning'}>
              {statusInfo.botEnabled ? 'Bot aktif' : 'Bot tidak aktif'}
            </Badge>
          ) : null
        }
      />

      {statusInfo && !statusInfo.configured && (
        <Alert variant="warning">
          <AlertTitle>WhatsApp belum tersambung</AlertTitle>
          <AlertDescription>
            Isi <code className="font-mono">FONNTE_TOKEN</code> dan{' '}
            <code className="font-mono">WA_WEBHOOK_SECRET</code> pada environment backend,
            lalu daftarkan URL webhook di dashboard Fonnte. Selama belum diisi, pesan
            WhatsApp tidak akan masuk ke sini.
          </AlertDescription>
        </Alert>
      )}

      {statusInfo?.configured && !statusInfo.botEnabled && (
        <Alert variant="info">
          <AlertTitle>Bot belum diaktifkan</AlertTitle>
          <AlertDescription>
            Set <code className="font-mono">WA_BOT_ENABLED=true</code> agar pesan dibalas
            otomatis. Pesan yang masuk tetap tercatat meski bot nonaktif.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent className="space-y-4 p-0">
          <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <form onSubmit={handleSearch} className="flex w-full max-w-sm gap-2">
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Cari nomor pesanan, nama, atau nomor WA"
                aria-label="Cari pesanan"
              />
              <Button type="submit" variant="outline" aria-label="Cari">
                <Search aria-hidden="true" />
              </Button>
            </form>

            <div className="w-full sm:w-48">
              <Select value={status || 'ALL'} onValueChange={handleStatusChange}>
                <SelectTrigger aria-label="Filter status pesanan">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Semua status</SelectItem>
                  {ORDER_STATUSES.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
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
                  title="Belum ada pesanan"
                  description="Pesanan dari WhatsApp akan muncul di sini setelah bot tersambung."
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
                    <TableHead>Item</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((order) => (
                    <TableRow key={order.id}>
                      <TableCell>
                        <p className="font-mono text-xs font-medium text-slate-800">
                          {order.orderNumber}
                        </p>
                        <p className="text-xs text-slate-400">
                          {formatDateTime(order.createdAt)}
                        </p>
                      </TableCell>
                      <TableCell>
                        <p className="text-sm font-medium text-slate-800">
                          {order.customerName || 'Tanpa nama'}
                        </p>
                        <p className="text-xs text-slate-500">{order.customerPhone}</p>
                      </TableCell>
                      <TableCell className="text-sm text-slate-600">
                        {order.items.length} item
                      </TableCell>
                      <TableCell className="text-sm text-slate-700">
                        {order.totalAmount === null ? '—' : formatRupiah(order.totalAmount)}
                      </TableCell>
                      <TableCell>
                        <OrderStatusBadge status={order.status} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="outline" onClick={() => openDetail(order)}>
                          Detail
                        </Button>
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

      <PesananDetail
        orderId={selectedId}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        onChanged={orders.reload}
        products={productList}
      />
    </div>
  )
}
