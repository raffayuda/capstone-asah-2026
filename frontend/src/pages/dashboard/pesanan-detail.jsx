import { ExternalLink, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { ErrorState, LoadingState } from '@/components/state-blocks'
import { OrderStatusBadge, PaymentMethodBadge } from '@/components/status-badges'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { Separator } from '@/components/ui/separator'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints, mediaUrl } from '@/lib/api'
import { ORDER_STATUSES, PAYMENT_METHODS } from '@/lib/constants'
import { formatDateTime, formatRupiah } from '@/lib/format'

export function PesananDetail({ orderId, open, onOpenChange, onChanged, products }) {
  const { data, loading, error, reload } = useApiResource(
    ({ signal }) => api.get(`${endpoints.whatsappOrders}/${orderId}`, { signal }),
    [orderId],
    { enabled: open && Boolean(orderId) },
  )

  const order = data?.data ?? null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Detail pesanan</DialogTitle>
          <DialogDescription>
            Periksa dan lengkapi pesanan sebelum dijadikan transaksi. Data dari chat
            tidak langsung menjadi transaksi keuangan.
          </DialogDescription>
        </DialogHeader>

        {loading && <LoadingState rows={3} />}
        {!loading && error && <ErrorState error={error} onRetry={reload} />}
        {!loading && !error && order && (
          <PesananForm
            key={order.updatedAt}
            order={order}
            products={products}
            onChanged={onChanged}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function PesananForm({ order, products, onChanged, onClose }) {
  const [form, setForm] = useState(() => ({
    customerName: order.customerName ?? '',
    address: order.address ?? '',
    notes: order.notes ?? '',
    paymentMethod: order.paymentMethod ?? '',
    status: order.status,
  }))
  const [items, setItems] = useState(() =>
    order.items
      .filter((item) => item.productId)
      .map((item) => ({ productId: item.productId, quantity: item.quantity })),
  )
  const [newItem, setNewItem] = useState({ productId: '', quantity: '1' })
  const [cancelReason, setCancelReason] = useState('')
  const [busy, setBusy] = useState(false)

  const locked = Boolean(order.convertedTransactionId) || order.status === 'DIBATALKAN'
  const hasUnresolvedItems = order.items.some((item) => !item.productId)

  function unitPrice(productId) {
    const product = products.find((item) => item.id === productId)
    if (product) return product.price
    const existing = order.items.find((item) => item.productId === productId)
    return existing?.unitPriceSnapshot ?? 0
  }

  function productName(productId) {
    const product = products.find((item) => item.id === productId)
    return product?.name ?? order.items.find((item) => item.productId === productId)?.productNameSnapshot ?? 'Produk'
  }

  const totalPreview = items.reduce(
    (sum, item) => sum + unitPrice(item.productId) * item.quantity,
    0,
  )

  function addItem() {
    if (!newItem.productId) {
      toast.error('Pilih produk terlebih dahulu.')
      return
    }

    const quantity = Number.parseInt(newItem.quantity, 10)
    if (!Number.isInteger(quantity) || quantity < 1) {
      toast.error('Kuantitas minimal 1.')
      return
    }

    setItems((previous) => {
      const existing = previous.find((item) => item.productId === newItem.productId)
      if (existing) {
        return previous.map((item) =>
          item.productId === newItem.productId
            ? { ...item, quantity: item.quantity + quantity }
            : item,
        )
      }
      return [...previous, { productId: newItem.productId, quantity }]
    })

    setNewItem({ productId: '', quantity: '1' })
  }

  async function handleSave() {
    setBusy(true)
    try {
      await api.patch(`${endpoints.whatsappOrders}/${order.id}`, {
        customerName: form.customerName.trim() || null,
        address: form.address.trim() || null,
        notes: form.notes.trim() || null,
        paymentMethod: form.paymentMethod || null,
        status: form.status,
        items,
      })
      toast.success('Pesanan disimpan.')
      onChanged()
    } catch (caught) {
      toast.error(caught?.message || 'Gagal menyimpan pesanan.')
    } finally {
      setBusy(false)
    }
  }

  async function handleConvert() {
    if (!form.paymentMethod) {
      toast.error('Tentukan metode pembayaran sebelum konversi.')
      return
    }

    setBusy(true)
    try {
      const response = await api.post(`${endpoints.whatsappOrders}/${order.id}/convert`, {
        paymentMethod: form.paymentMethod,
      })
      toast.success(
        `Transaksi ${response?.data?.transaction?.transactionNumber ?? ''} berhasil dibuat.`,
      )
      onChanged()
      onClose()
    } catch (caught) {
      toast.error(caught?.message || 'Gagal mengonversi pesanan.')
    } finally {
      setBusy(false)
    }
  }

  async function handleCancel() {
    if (cancelReason.trim().length < 5) {
      toast.error('Alasan pembatalan minimal 5 karakter.')
      return
    }

    setBusy(true)
    try {
      await api.post(`${endpoints.whatsappOrders}/${order.id}/cancel`, {
        reason: cancelReason.trim(),
      })
      toast.success('Pesanan dibatalkan.')
      onChanged()
    } catch (caught) {
      toast.error(caught?.message || 'Gagal membatalkan pesanan.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{order.orderNumber}</Badge>
        <OrderStatusBadge status={order.status} />
        {order.paymentMethod && <PaymentMethodBadge method={order.paymentMethod} />}
        <Badge variant="neutral">{order.source}</Badge>
        <span className="text-xs text-slate-400">{formatDateTime(order.createdAt)}</span>
      </div>

      {order.convertedTransaction && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          Sudah menjadi transaksi{' '}
          <span className="font-mono font-semibold">
            {order.convertedTransaction.transactionNumber}
          </span>{' '}
          sebesar {formatRupiah(order.convertedTransaction.totalAmount)}.
        </div>
      )}

      {hasUnresolvedItems && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          Sebagian item dari chat belum cocok dengan katalog produk. Pilih produk dari
          katalog agar pesanan dapat dijadikan transaksi.
        </p>
      )}

      {/* Data pelanggan */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="order-name">Nama pelanggan</Label>
          <Input
            id="order-name"
            value={form.customerName}
            onChange={(event) => setForm((prev) => ({ ...prev, customerName: event.target.value }))}
            disabled={locked}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="order-phone">Nomor WhatsApp</Label>
          <Input id="order-phone" value={order.customerPhone} disabled readOnly />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="order-address">Alamat pengantaran</Label>
          <Input
            id="order-address"
            value={form.address}
            onChange={(event) => setForm((prev) => ({ ...prev, address: event.target.value }))}
            disabled={locked}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="order-payment">Metode pembayaran</Label>
          <Select
            value={form.paymentMethod || undefined}
            onValueChange={(value) => setForm((prev) => ({ ...prev, paymentMethod: value }))}
            disabled={locked}
          >
            <SelectTrigger id="order-payment">
              <SelectValue placeholder="Belum ditentukan" />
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
        <div className="space-y-2">
          <Label htmlFor="order-status">Status pesanan</Label>
          <Select
            value={form.status}
            onValueChange={(value) => setForm((prev) => ({ ...prev, status: value }))}
            disabled={locked}
          >
            <SelectTrigger id="order-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ORDER_STATUSES.map((status) => (
                <SelectItem key={status.value} value={status.value}>
                  {status.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="order-notes">Catatan</Label>
          <Textarea
            id="order-notes"
            value={form.notes}
            onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value }))}
            rows={3}
            disabled={locked}
          />
        </div>
      </div>

      <Separator />

      {/* Item pesanan */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-slate-800">Item pesanan</p>
          <p className="text-sm text-slate-500">
            Total: <span className="font-semibold text-slate-800">{formatRupiah(totalPreview)}</span>
          </p>
        </div>

        {items.length === 0 && (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-sm text-slate-500">
            Belum ada item dari katalog. Tambahkan item di bawah.
          </p>
        )}

        {items.map((item) => (
          <div
            key={item.productId}
            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-800">
                {productName(item.productId)}
              </p>
              <p className="text-xs text-slate-500">
                {formatRupiah(unitPrice(item.productId))} × {item.quantity} ={' '}
                {formatRupiah(unitPrice(item.productId) * item.quantity)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min="1"
                className="w-20"
                value={item.quantity}
                disabled={locked}
                aria-label={`Kuantitas ${productName(item.productId)}`}
                onChange={(event) => {
                  const quantity = Number.parseInt(event.target.value, 10)
                  setItems((previous) =>
                    previous.map((row) =>
                      row.productId === item.productId
                        ? { ...row, quantity: Number.isInteger(quantity) && quantity > 0 ? quantity : 1 }
                        : row,
                    ),
                  )
                }}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={locked}
                aria-label={`Hapus ${productName(item.productId)}`}
                onClick={() =>
                  setItems((previous) => previous.filter((row) => row.productId !== item.productId))
                }
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
          </div>
        ))}

        {!locked && (
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-48 flex-1 space-y-2">
              <Label htmlFor="new-item-product">Tambah produk</Label>
              <Select
                value={newItem.productId || undefined}
                onValueChange={(value) => setNewItem((prev) => ({ ...prev, productId: value }))}
              >
                <SelectTrigger id="new-item-product">
                  <SelectValue placeholder="Pilih produk" />
                </SelectTrigger>
                <SelectContent>
                  {products.map((product) => (
                    <SelectItem key={product.id} value={product.id}>
                      {product.name} — {formatRupiah(product.price)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-24 space-y-2">
              <Label htmlFor="new-item-qty">Jumlah</Label>
              <Input
                id="new-item-qty"
                type="number"
                min="1"
                value={newItem.quantity}
                onChange={(event) => setNewItem((prev) => ({ ...prev, quantity: event.target.value }))}
              />
            </div>
            <Button type="button" variant="outline" onClick={addItem}>
              <Plus aria-hidden="true" />
              Tambah
            </Button>
          </div>
        )}
      </div>

      <Separator />

      {/* Percakapan */}
      <div className="space-y-3">
        <p className="text-sm font-semibold text-slate-800">Percakapan WhatsApp</p>

        {order.messages.length === 0 && (
          <p className="text-sm text-slate-500">Belum ada pesan yang terkait pesanan ini.</p>
        )}

        <ul className="space-y-2">
          {order.messages.map((message) => (
            <li
              key={message.id}
              className={
                message.direction === 'IN'
                  ? 'rounded-xl bg-slate-50 p-3 text-sm text-slate-700'
                  : 'rounded-xl bg-brand-50 p-3 text-sm text-brand-800'
              }
            >
              <p className="mb-1 text-xs font-medium text-slate-500">
                {message.direction === 'IN' ? 'Pelanggan' : 'Depot'} ·{' '}
                {formatDateTime(message.createdAt)}
              </p>
              <p className="whitespace-pre-wrap">{message.body || '(tanpa teks)'}</p>

              {message.mediaStorageKey && (
                <a
                  href={mediaUrl(`${endpoints.whatsappMessages}/${message.id}/media`)}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand-700 underline"
                >
                  <ExternalLink className="size-3" aria-hidden="true" />
                  Lihat lampiran
                </a>
              )}
            </li>
          ))}
        </ul>
      </div>

      <Separator />

      {/* Aksi */}
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={handleSave} loading={busy} disabled={locked}>
            Simpan perubahan
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={handleConvert}
            disabled={busy || locked}
          >
            Jadikan transaksi
          </Button>
        </div>

        {!locked && (
          <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 p-3">
            <div className="min-w-48 flex-1 space-y-2">
              <Label htmlFor="order-cancel-reason">Batalkan pesanan</Label>
              <Input
                id="order-cancel-reason"
                value={cancelReason}
                onChange={(event) => setCancelReason(event.target.value)}
                placeholder="Alasan pembatalan (min. 5 karakter)"
              />
            </div>
            <Button
              type="button"
              variant="destructive"
              onClick={handleCancel}
              disabled={busy}
            >
              Batalkan
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
