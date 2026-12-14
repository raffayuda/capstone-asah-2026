import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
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
import { api, endpoints, pickItems } from '@/lib/api'
import { FULFILLMENT_TYPES, PAYMENT_METHODS } from '@/lib/constants'
import { formatRupiah } from '@/lib/format'

function isDeliveryFeeItem(item) {
  return !item?.productId && item?.productNameSnapshot === 'Ongkos kirim'
}

function extractEditableItems(record, mode) {
  const rawItems = Array.isArray(record?.items) ? record.items : []
  const catalogRows = mode === 'transaction'
    ? rawItems.filter((item) => !isDeliveryFeeItem(item))
    : rawItems

  return catalogRows.map((item) => ({
    key: item.id || `${item.productId || 'custom'}-${Math.random().toString(36).slice(2, 8)}`,
    productId: item.productId || '',
    quantity: Math.max(1, Number(item.quantity) || 1),
    fallbackName: item.productNameSnapshot || 'Layanan',
    fallbackPrice: Number(item.unitPriceSnapshot ?? 0),
  }))
}

function itemsFingerprint(rows) {
  return rows.map((row) => `${row.productId}:${Number(row.quantity) || 0}`).join('|')
}

export function ConfirmDeleteDialog({
  open,
  onOpenChange,
  title,
  description,
  loading = false,
  confirmLabel = 'Ya, hapus',
  onConfirm,
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={loading}>Batal</AlertDialogCancel>
          <AlertDialogAction
            disabled={loading}
            onClick={(event) => {
              event.preventDefault()
              onConfirm?.()
            }}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            {loading ? 'Menghapus…' : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function createInitialForm(record, mode) {
  const isOrder = mode === 'order'
  const initialItems = extractEditableItems(record, mode)
  const hasFee = isOrder
    ? (record?.deliveryFee ?? 0) > 0
    : (record?.items ?? []).some(isDeliveryFeeItem)

  return {
    form: {
      customerName: record?.customerName || '',
      customerPhone: record?.customerPhone || '',
      fulfillmentType: record?.fulfillmentType || 'PICKUP',
      address: record?.address || '',
      includeDeliveryFee: record?.fulfillmentType === 'DELIVERY' ? hasFee : true,
      paymentMethod: record?.paymentMethod || 'TUNAI',
      notes: record?.notes || '',
      items: initialItems,
    },
    initialFingerprint: itemsFingerprint(initialItems),
  }
}

function RecordEditForm({ mode, record, products, deliveryFeeRate, onCancel, onSaved }) {
  const isOrder = mode === 'order'
  const [saving, setSaving] = useState(false)
  const [initial] = useState(() => createInitialForm(record, mode))
  const [form, setForm] = useState(initial.form)
  const initialFingerprint = initial.initialFingerprint

  const activeProducts = useMemo(
    () => products.filter((item) => item.isActive),
    [products],
  )

  const productMap = useMemo(
    () => new Map(products.map((item) => [item.id, item])),
    [products],
  )

  const preview = useMemo(() => {
    const subtotal = form.items.reduce((sum, row) => {
      const product = productMap.get(row.productId)
      const price = product ? product.price : row.fallbackPrice
      const qty = Math.max(0, Number(row.quantity) || 0)
      return sum + price * qty
    }, 0)

    const fee =
      form.fulfillmentType === 'DELIVERY' && form.includeDeliveryFee
        ? deliveryFeeRate
        : 0

    return { subtotal, fee, total: subtotal + fee }
  }, [form.items, form.fulfillmentType, form.includeDeliveryFee, deliveryFeeRate, productMap])

  function updateRow(index, patch) {
    setForm((current) => ({
      ...current,
      items: current.items.map((row, idx) => (idx === index ? { ...row, ...patch } : row)),
    }))
  }

  function addRow() {
    const firstActive = activeProducts[0] || products[0]
    if (!firstActive) {
      toast.error('Katalog layanan belum tersedia.')
      return
    }
    setForm((current) => ({
      ...current,
      items: [
        ...current.items,
        {
          key: `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          productId: firstActive.id,
          quantity: 1,
          fallbackName: firstActive.name,
          fallbackPrice: firstActive.price,
        },
      ],
    }))
  }

  function removeRow(index) {
    setForm((current) => ({
      ...current,
      items: current.items.filter((_, idx) => idx !== index),
    }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!record?.id) return

    if (form.items.length === 0) {
      toast.error('Minimal satu layanan harus terisi.')
      return
    }

    const itemsChanged = itemsFingerprint(form.items) !== initialFingerprint
    const hasInvalidProduct = form.items.some((row) => !row.productId)
    if (itemsChanged && hasInvalidProduct) {
      toast.error('Pilih layanan dari katalog untuk setiap baris item.')
      return
    }

    const normalizedItems = form.items.map((row) => ({
      productId: row.productId,
      quantity: Math.max(1, Math.min(9999, Math.trunc(Number(row.quantity) || 1))),
    }))

    const payload = {
      customerName: form.customerName.trim() || null,
      customerPhone: form.customerPhone.trim() || null,
      fulfillmentType: form.fulfillmentType,
      address: form.fulfillmentType === 'DELIVERY' ? form.address.trim() || null : null,
      includeDeliveryFee:
        form.fulfillmentType === 'DELIVERY' ? form.includeDeliveryFee : false,
      paymentMethod: form.paymentMethod,
      notes: form.notes.trim() || null,
      ...(itemsChanged ? { items: normalizedItems } : {}),
    }

    setSaving(true)
    try {
      const targetEndpoint = isOrder
        ? `${endpoints.orders}/${record.id}`
        : `${endpoints.transactions}/${record.id}`
      const response = await api.patch(targetEndpoint, payload)
      toast.success(
        isOrder
          ? `Pesanan ${record.orderNumber || ''} diperbarui.`
          : `Transaksi ${record.transactionNumber || ''} diperbarui.`,
      )
      onCancel()
      onSaved?.(response?.data)
    } catch (caught) {
      toast.error(
        caught?.message ||
          (isOrder ? 'Gagal memperbarui pesanan.' : 'Gagal memperbarui transaksi.'),
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <Label>Daftar Layanan</Label>
          <Button type="button" size="sm" variant="outline" onClick={addRow}>
            <Plus className="size-3.5" aria-hidden="true" />
            Tambah layanan
          </Button>
        </div>

        <div className="space-y-2">
          {form.items.map((row, index) => {
            const selectedProduct = productMap.get(row.productId)
            const options = selectedProduct
              ? products.filter((p) => p.isActive || p.id === selectedProduct.id)
              : activeProducts

            return (
              <div
                key={row.key}
                className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 sm:grid-cols-[1fr_92px_auto]"
              >
                <Select
                  value={row.productId || 'LEGACY'}
                  onValueChange={(value) => {
                    if (value === 'LEGACY') return
                    const prod = productMap.get(value)
                    updateRow(index, {
                      productId: value,
                      fallbackName: prod?.name || row.fallbackName,
                      fallbackPrice: prod?.price ?? row.fallbackPrice,
                    })
                  }}
                >
                  <SelectTrigger aria-label={`Layanan baris ${index + 1}`} className="bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {!row.productId && (
                      <SelectItem value="LEGACY">
                        {row.fallbackName} ({formatRupiah(row.fallbackPrice)})
                      </SelectItem>
                    )}
                    {options.map((product) => (
                      <SelectItem key={product.id} value={product.id}>
                        {product.name} ({formatRupiah(product.price)})
                        {!product.isActive ? ' [Nonaktif]' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Input
                  type="number"
                  min={1}
                  max={9999}
                  value={row.quantity}
                  aria-label={`Kuantitas baris ${index + 1}`}
                  className="bg-white"
                  onChange={(event) =>
                    updateRow(index, {
                      quantity: Math.max(1, Number(event.target.value) || 1),
                    })
                  }
                />

                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={form.items.length <= 1}
                  aria-label="Hapus layanan"
                  onClick={() => removeRow(index)}
                >
                  <Trash2 className="size-4 text-slate-500" aria-hidden="true" />
                </Button>
              </div>
            )
          })}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="edit-customer-name">Nama pelanggan (opsional)</Label>
          <Input
            id="edit-customer-name"
            value={form.customerName}
            onChange={(event) =>
              setForm((current) => ({ ...current, customerName: event.target.value }))
            }
            placeholder="Contoh: Pak Rohman"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-customer-phone">No. HP / WhatsApp (opsional)</Label>
          <Input
            id="edit-customer-phone"
            value={form.customerPhone}
            onChange={(event) =>
              setForm((current) => ({ ...current, customerPhone: event.target.value }))
            }
            placeholder="Contoh: 081234567890"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-fulfillment">Penerimaan</Label>
          <Select
            value={form.fulfillmentType}
            onValueChange={(value) =>
              setForm((current) => ({ ...current, fulfillmentType: value }))
            }
          >
            <SelectTrigger id="edit-fulfillment">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FULFILLMENT_TYPES.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-payment-method">Metode pembayaran</Label>
          <Select
            value={form.paymentMethod}
            onValueChange={(value) =>
              setForm((current) => ({ ...current, paymentMethod: value }))
            }
          >
            <SelectTrigger id="edit-payment-method">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAYMENT_METHODS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {form.fulfillmentType === 'DELIVERY' && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
          <div className="space-y-1.5">
            <Label htmlFor="edit-address">Alamat pengantaran</Label>
            <Input
              id="edit-address"
              value={form.address}
              onChange={(event) =>
                setForm((current) => ({ ...current, address: event.target.value }))
              }
              placeholder="Contoh: Jl. Sudirman No. 10"
            />
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
            <Checkbox
              checked={form.includeDeliveryFee}
              onCheckedChange={(checked) =>
                setForm((current) => ({
                  ...current,
                  includeDeliveryFee: checked === true,
                }))
              }
            />
            <span>Sertakan ongkos kirim ({formatRupiah(deliveryFeeRate)})</span>
          </label>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="edit-notes">Catatan (opsional)</Label>
        <Textarea
          id="edit-notes"
          rows={2}
          value={form.notes}
          onChange={(event) =>
            setForm((current) => ({ ...current, notes: event.target.value }))
          }
          placeholder="Catatan tambahan..."
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
        <div className="text-slate-600">
          Subtotal: <strong className="text-slate-800">{formatRupiah(preview.subtotal)}</strong>
          {preview.fee > 0 ? ` · Ongkir ${formatRupiah(preview.fee)}` : ''}
        </div>
        <div className="text-sm font-semibold text-slate-900">
          Estimasi Total: {formatRupiah(preview.total)}
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Batal
        </Button>
        <Button type="submit" loading={saving}>
          Simpan Perubahan
        </Button>
      </DialogFooter>
    </form>
  )
}

export function RecordEditDialog({ open, onOpenChange, mode, record, onSaved }) {
  const isOrder = mode === 'order'
  const [products, setProducts] = useState([])
  const [deliveryFeeRate, setDeliveryFeeRate] = useState(5000)

  useEffect(() => {
    if (!open) return undefined
    let active = true

    Promise.all([
      api.get(endpoints.products).catch(() => null),
      api.get(endpoints.publicOrderConfig).catch(() => null),
    ]).then(([productsRes, configRes]) => {
      if (!active) return
      const loadedProducts = pickItems(productsRes)
      if (loadedProducts.length > 0) {
        setProducts(loadedProducts)
      }
      const fee = configRes?.data?.deliveryFee
      if (typeof fee === 'number' && Number.isFinite(fee)) {
        setDeliveryFeeRate(fee)
      }
    })

    return () => {
      active = false
    }
  }, [open])

  const labelNumber = isOrder ? record?.orderNumber : record?.transactionNumber

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isOrder ? 'Edit Pesanan' : 'Edit Transaksi'} {labelNumber || ''}
          </DialogTitle>
          <DialogDescription>
            Perbarui layanan, data pelanggan, penerimaan, atau metode pembayaran. Total akhir tetap dihitung ulang oleh server.
          </DialogDescription>
        </DialogHeader>

        {open && record ? (
          <RecordEditForm
            key={`${mode}-${record.id}-${record.updatedAt || ''}`}
            mode={mode}
            record={record}
            products={products}
            deliveryFeeRate={deliveryFeeRate}
            onCancel={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
