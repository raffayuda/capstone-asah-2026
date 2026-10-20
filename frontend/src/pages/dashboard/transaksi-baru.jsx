import { zodResolver } from '@hookform/resolvers/zod'
import { Minus, Plus, ShoppingCart, Trash2, Upload } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'

import { PageHeader } from '@/components/page-header'
import { AsyncBoundary } from '@/components/state-blocks'
import { Alert, AlertDescription } from '@/components/ui/alert'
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
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table'
import { api, endpoints, pickItems } from '@/lib/api'
import { useApiResource } from '@/hooks/useApiResource'
import {
  ACCEPTED_PAYMENT_PROOF_TYPES,
  MAX_PAYMENT_PROOF_SIZE,
  PAYMENT_METHODS,
} from '@/lib/constants'
import { formatRupiah } from '@/lib/format'

const schema = z.object({
  paymentMethod: z.enum(['TUNAI', 'NON_TUNAI'], {
    errorMap: () => ({ message: 'Pilih metode pembayaran' }),
  }),
  notes: z.string().max(500, 'Catatan maksimal 500 karakter').optional(),
})

export function TransaksiBaru() {
  const navigate = useNavigate()
  const fileInputRef = useRef(null)
  const [items, setItems] = useState([])
  const [selectedProductId, setSelectedProductId] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [proofFile, setProofFile] = useState(null)
  const [proofError, setProofError] = useState(null)
  const [created, setCreated] = useState(null)

  const products = useApiResource(({ signal }) =>
    api.get(endpoints.products, { params: { isActive: true }, signal }),
  )

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { paymentMethod: 'TUNAI', notes: '' },
  })

  const paymentMethod = watch('paymentMethod')
  const productList = pickItems(products.data)

  const totalPreview = useMemo(
    () =>
      items.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [items],
  )

  function addItem() {
    const product = productList.find((item) => item.id === selectedProductId)
    if (!product) {
      toast.error('Pilih produk terlebih dahulu')
      return
    }

    setItems((current) => {
      const existing = current.find((item) => item.productId === product.id)
      if (existing) {
        return current.map((item) =>
          item.productId === product.id
            ? { ...item, quantity: item.quantity + quantity }
            : item,
        )
      }
      return [
        ...current,
        {
          productId: product.id,
          name: product.name,
          price: Number(product.price),
          quantity,
        },
      ]
    })

    setSelectedProductId('')
    setQuantity(1)
  }

  function changeQuantity(productId, delta) {
    setItems((current) =>
      current
        .map((item) =>
          item.productId === productId
            ? { ...item, quantity: item.quantity + delta }
            : item,
        )
        .filter((item) => item.quantity > 0),
    )
  }

  function handleProofChange(event) {
    const file = event.target.files?.[0]
    setProofError(null)

    if (!file) {
      setProofFile(null)
      return
    }

    if (!ACCEPTED_PAYMENT_PROOF_TYPES.includes(file.type)) {
      setProofFile(null)
      setProofError('Format berkas harus JPEG, PNG, atau WebP.')
      event.target.value = ''
      return
    }

    if (file.size > MAX_PAYMENT_PROOF_SIZE) {
      setProofFile(null)
      setProofError('Ukuran berkas maksimal 5 MB.')
      event.target.value = ''
      return
    }

    setProofFile(file)
  }

  async function onSubmit(values) {
    if (items.length === 0) {
      toast.error('Tambahkan minimal satu produk ke transaksi')
      return
    }

    const payload = {
      items: items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
      })),
      paymentMethod: values.paymentMethod,
      notes: values.notes?.trim() ? values.notes.trim() : null,
    }

    const response = await api.post(endpoints.transactions, payload)
    const transaction = response?.data

    if (values.paymentMethod === 'NON_TUNAI' && proofFile) {
      const formData = new FormData()
      formData.append('proof', proofFile)
      await api.upload(
        `${endpoints.transactions}/${transaction.id}/payment-proof`,
        formData,
      )
    }

    setCreated(transaction)
    setItems([])
    setProofFile(null)
    products.reload()
  }

  function resetForm() {
    setCreated(null)
    navigate('/dashboard/transaksi')
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transaksi Baru"
        description="Pilih produk, tentukan kuantitas, lalu pilih metode pembayaran."
      />

      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Item Transaksi</CardTitle>
              <CardDescription>
                Tambahkan satu atau lebih produk yang dijual pelanggan.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <AsyncBoundary
                loading={products.loading}
                error={products.error}
                onRetry={products.reload}
                isEmpty={productList.length === 0}
                loadingRows={2}
                emptyState={
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
                    Belum ada produk aktif. Tambahkan produk pada halaman Layanan &amp;
                    Harga terlebih dahulu.
                  </div>
                }
              >
                <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
                  <div className="space-y-2">
                    <Label htmlFor="product">Produk</Label>
                    <Select
                      value={selectedProductId}
                      onValueChange={setSelectedProductId}
                    >
                      <SelectTrigger id="product">
                        <SelectValue placeholder="Pilih produk" />
                      </SelectTrigger>
                      <SelectContent>
                        {productList.map((product) => (
                          <SelectItem key={product.id} value={product.id}>
                            {product.name} · {formatRupiah(product.price)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="quantity">Kuantitas</Label>
                    <Input
                      id="quantity"
                      type="number"
                      min={1}
                      value={quantity}
                      onChange={(event) =>
                        setQuantity(Math.max(1, Number(event.target.value) || 1))
                      }
                      className="w-24"
                    />
                  </div>

                  <Button type="button" onClick={addItem}>
                    <Plus aria-hidden="true" />
                    Tambah
                  </Button>
                </div>
              </AsyncBoundary>

              {items.length > 0 ? (
                <Table>
                  <TableBody>
                    {items.map((item) => (
                      <TableRow key={item.productId}>
                        <TableCell className="font-medium text-slate-900">
                          {item.name}
                        </TableCell>
                        <TableCell className="text-slate-500">
                          {formatRupiah(item.price)} × {item.quantity}
                        </TableCell>
                        <TableCell className="text-right font-semibold text-slate-900">
                          {formatRupiah(item.price * item.quantity)}
                        </TableCell>
                        <TableCell className="w-px">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() => changeQuantity(item.productId, -1)}
                              aria-label={`Kurangi kuantitas ${item.name}`}
                            >
                              <Minus aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() => changeQuantity(item.productId, 1)}
                              aria-label={`Tambah kuantitas ${item.name}`}
                            >
                              <Plus aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() =>
                                setItems((current) =>
                                  current.filter(
                                    (row) => row.productId !== item.productId,
                                  ),
                                )
                              }
                              aria-label={`Hapus ${item.name}`}
                            >
                              <Trash2 aria-hidden="true" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center">
                  <ShoppingCart className="size-6 text-slate-300" aria-hidden="true" />
                  <p className="text-sm text-slate-500">
                    Belum ada item. Tambahkan produk di atas.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Pembayaran</CardTitle>
              <CardDescription>
                Bukti pembayaran hanya dapat diunggah untuk transaksi non-tunai.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Metode Pembayaran</Label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {PAYMENT_METHODS.map((method) => (
                    <label
                      key={method.value}
                      className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm font-medium text-slate-700 has-checked:border-brand-500 has-checked:bg-brand-50"
                    >
                      <input
                        type="radio"
                        value={method.value}
                        className="size-4 accent-brand-600"
                        {...register('paymentMethod')}
                      />
                      {method.label}
                    </label>
                  ))}
                </div>
                {errors.paymentMethod && (
                  <p className="text-xs text-red-600">{errors.paymentMethod.message}</p>
                )}
              </div>

              {paymentMethod === 'NON_TUNAI' && (
                <div className="space-y-2">
                  <Label htmlFor="proof">Bukti Pembayaran (opsional saat pencatatan)</Label>
                  <Input
                    id="proof"
                    ref={fileInputRef}
                    type="file"
                    accept={ACCEPTED_PAYMENT_PROOF_TYPES.join(',')}
                    onChange={handleProofChange}
                    aria-invalid={Boolean(proofError)}
                  />
                  <p className="text-xs text-slate-500">
                    Format JPEG, PNG, atau WebP. Maksimal 5 MB. Bukti dapat diunggah
                    kembali dari halaman detail transaksi.
                  </p>
                  {proofError && <p className="text-xs text-red-600">{proofError}</p>}
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="notes">Catatan (opsional)</Label>
                <Textarea
                  id="notes"
                  placeholder="Contoh: pesanan untuk acara kantor"
                  aria-invalid={Boolean(errors.notes)}
                  {...register('notes')}
                />
                {errors.notes && (
                  <p className="text-xs text-red-600">{errors.notes.message}</p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="xl:col-span-1">
          <Card className="sticky top-24">
            <CardHeader>
              <CardTitle>Ringkasan</CardTitle>
              <CardDescription>
                Total final dihitung ulang oleh server saat transaksi disimpan.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="space-y-2 text-sm">
                {items.map((item) => (
                  <div
                    key={item.productId}
                    className="flex items-center justify-between text-slate-600"
                  >
                    <span>
                      {item.name} × {item.quantity}
                    </span>
                    <span>{formatRupiah(item.price * item.quantity)}</span>
                  </div>
                ))}
                {items.length === 0 && (
                  <p className="text-slate-400">Belum ada item dipilih.</p>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-4">
                <span className="font-semibold text-slate-900">Total</span>
                <span className="text-2xl font-extrabold text-brand-600">
                  {formatRupiah(totalPreview)}
                </span>
              </div>

              <Button
                type="submit"
                className="w-full"
                loading={isSubmitting}
                disabled={items.length === 0}
              >
                Simpan Transaksi
              </Button>

              {paymentMethod === 'NON_TUNAI' && (
                <p className="flex items-start gap-2 text-xs text-slate-500">
                  <Upload className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  Mengunggah bukti pembayaran belum berarti pembayaran terverifikasi.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </form>

      {created && (
        <SuccessDialog transaction={created} onClose={resetForm} />
      )}
    </div>
  )
}

function SuccessDialog({ transaction, onClose }) {
  const navigate = useNavigate()

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-lg">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Transaksi berhasil disimpan
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Nomor transaksi <span className="font-medium">{transaction.transactionNumber}</span>{' '}
            totaling {formatRupiah(transaction.totalAmount)}.
          </p>
        </div>

        <Alert variant="info">
          <AlertDescription>
            Bukti pembayaran non-tunai belum berarti terverifikasi. Verifikasi dilakukan
            manual oleh pemilik depot.
          </AlertDescription>
        </Alert>

        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose}>
            Kembali ke daftar
          </Button>
          <Button
            onClick={() =>
              navigate(`/dashboard/transaksi/${transaction.id}`, { replace: true })
            }
          >
            Lihat detail
          </Button>
        </div>
      </div>
    </div>
  )
}