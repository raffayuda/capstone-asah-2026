import { motion } from 'framer-motion'
import {
  ArrowRight,
  Bike,
  Check,
  Clock3,
  Info,
  Minus,
  Plus,
  ShoppingBasket,
  Store,
  Wallet,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'

import { AsyncBoundary } from '@/components/state-blocks'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints, isRequestCanceled, pickItems } from '@/lib/api'
import { DELIVERY_WEATHER_OPTIONS } from '@/lib/constants'
import { formatRupiah } from '@/lib/format'
import { fadeUp } from '@/lib/motion'
import { rememberOrder } from '@/lib/order-storage'
import { cn } from '@/lib/utils'

const TIME_SLOTS = ['08:00', '09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00']

function todayInputValue() {
  const now = new Date()
  const offset = now.getTimezoneOffset()
  return new Date(now.getTime() - offset * 60_000).toISOString().slice(0, 10)
}

function maxDateInputValue(days) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  const offset = date.getTimezoneOffset()
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10)
}

function QuantityStepper({ value, onChange, label }) {
  return (
    <div className="flex items-center border border-line">
      <button
        type="button"
        onClick={() => onChange(Math.max(0, value - 1))}
        className="grid size-8 place-items-center text-muted transition-colors hover:bg-mist hover:text-ink"
        aria-label={`Kurangi ${label}`}
      >
        <Minus className="size-3.5" aria-hidden="true" />
      </button>
      <span className="w-8 text-center font-mono text-[12px] tabular-nums text-ink">
        {value}
      </span>
      <button
        type="button"
        onClick={() => onChange(Math.min(99, value + 1))}
        className="grid size-8 place-items-center text-muted transition-colors hover:bg-mist hover:text-ink"
        aria-label={`Tambah ${label}`}
      >
        <Plus className="size-3.5" aria-hidden="true" />
      </button>
    </div>
  )
}

function ChoiceCard({ icon: Icon, title, detail, active, onSelect }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={cn(
        'flex items-start gap-3 border p-4 text-left transition-colors',
        active
          ? 'border-ink bg-mist'
          : 'border-line bg-white hover:border-line-strong hover:bg-paper',
      )}
    >
      <span
        className={cn(
          'mt-0.5 grid size-8 shrink-0 place-items-center border',
          active ? 'border-ink bg-ink text-white' : 'border-line text-muted',
        )}
      >
        <Icon className="size-4" strokeWidth={1.6} aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block text-[13.5px] font-medium text-ink">{title}</span>
        <span className="mt-0.5 block text-[11.5px] leading-5 text-muted">{detail}</span>
      </span>
    </button>
  )
}

export function PesanPublik() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const preselected = searchParams.get('layanan')
  const formRef = useRef(null)

  const products = useApiResource(({ signal }) =>
    api.get(endpoints.publicProducts, { signal }),
  )
  const config = useApiResource(({ signal }) =>
    api.get(endpoints.publicOrderConfig, { signal }),
  )

  const productList = pickItems(products.data)
  const orderConfig = config.data?.data ?? { deliveryFee: 5000, maxDaysAhead: 14 }

  const [quantities, setQuantities] = useState(() =>
    preselected ? { [preselected]: 1 } : {},
  )
  const [form, setForm] = useState({
    customerName: '',
    customerPhone: '',
    fulfillmentType: 'DELIVERY',
    address: '',
    distanceKm: '3',
    weather: 'Clear',
    date: '',
    time: '09:00',
    paymentMethod: 'TUNAI',
    notes: '',
  })
  const [etaPreview, setEtaPreview] = useState(null)
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  const selectedItems = useMemo(
    () =>
      productList
        .filter((product) => (quantities[product.id] ?? 0) > 0)
        .map((product) => ({
          product,
          quantity: quantities[product.id],
          subtotal: product.price * quantities[product.id],
        })),
    [productList, quantities],
  )

  const subtotal = selectedItems.reduce((sum, item) => sum + item.subtotal, 0)
  const deliveryFee =
    form.fulfillmentType === 'DELIVERY' && selectedItems.length > 0
      ? orderConfig.deliveryFee
      : 0
  const total = subtotal + deliveryFee
  const totalQuantity = selectedItems.reduce((sum, item) => sum + item.quantity, 0) || 1

  useEffect(() => {
    if (form.fulfillmentType !== 'DELIVERY') {
      return undefined
    }

    const controller = new AbortController()
    const distanceNum = Math.min(Math.max(Number(form.distanceKm) || 3, 0.2), 50)
    const scheduledAt =
      form.date && form.time ? new Date(`${form.date}T${form.time}:00`).toISOString() : undefined

    const timer = setTimeout(() => {
      api
        .post(
          endpoints.publicDeliveryEta,
          {
            distanceKm: distanceNum,
            weather: form.weather,
            quantity: totalQuantity,
            scheduledAt,
          },
          { signal: controller.signal },
        )
        .then((response) => {
          setEtaPreview(response?.data ?? null)
        })
        .catch((caught) => {
          if (!isRequestCanceled(caught)) setEtaPreview(null)
        })
    }, 250)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [form.fulfillmentType, form.distanceKm, form.weather, form.date, form.time, totalQuantity])

  function setField(key, value) {
    setForm((previous) => ({ ...previous, [key]: value }))
    setErrors((previous) => ({ ...previous, [key]: undefined }))
  }

  function setQuantity(productId, quantity) {
    setQuantities((previous) => ({ ...previous, [productId]: quantity }))
    setErrors((previous) => ({ ...previous, items: undefined }))
  }

  function buildErrors() {
    const next = {}

    if (form.customerName.trim().length < 2) {
      next.customerName = 'Nama minimal 2 karakter.'
    }

    if (form.customerPhone.replace(/\D/g, '').length < 9) {
      next.customerPhone = 'Nomor WhatsApp minimal 9 digit.'
    }

    if (selectedItems.length === 0) {
      next.items = 'Pilih minimal satu layanan.'
    }

    if (form.fulfillmentType === 'DELIVERY' && form.address.trim().length < 8) {
      next.address = 'Alamat pengantaran minimal 8 karakter.'
    }

    if (form.date && !form.time) {
      next.date = 'Pilih jam pengantaran.'
    }

    return next
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitError(null)

    const nextErrors = buildErrors()
    setErrors(nextErrors)

    if (Object.keys(nextErrors).length > 0) {
      toast.error('Periksa kembali data pesanan.')
      return
    }

    const scheduledAt =
      form.date && form.time ? new Date(`${form.date}T${form.time}:00`).toISOString() : undefined

    setSubmitting(true)
    try {
      const response = await api.post(endpoints.publicOrders, {
        customerName: form.customerName.trim(),
        customerPhone: form.customerPhone.trim(),
        fulfillmentType: form.fulfillmentType,
        address: form.fulfillmentType === 'DELIVERY' ? form.address.trim() : undefined,
        deliveryDistanceKm:
          form.fulfillmentType === 'DELIVERY' ? Number(form.distanceKm) || 3 : undefined,
        deliveryWeather: form.fulfillmentType === 'DELIVERY' ? form.weather : undefined,
        scheduledAt,
        paymentMethod: form.paymentMethod,
        notes: form.notes.trim() || undefined,
        items: selectedItems.map((item) => ({
          productId: item.product.id,
          quantity: item.quantity,
        })),
      })

      const order = response?.data
      if (!order?.orderNumber || !order?.accessToken) {
        throw new Error('Nomor pesanan tidak diterima dari server.')
      }

      try {
        rememberOrder({
          orderNumber: order.orderNumber,
          accessToken: order.accessToken,
        })
      } catch {
        /* penyimpanan lokal opsional */
      }

      toast.success('Pesanan terkirim. Petugas akan mengonfirmasi.')
      navigate(`/pesanan/${order.orderNumber}?token=${order.accessToken}&baru=1`, {
        replace: true,
      })
    } catch (caught) {
      setSubmitError(caught?.message || 'Pesanan gagal dikirim. Coba lagi.')
    } finally {
      setSubmitting(false)
    }
  }

  const maxDate = maxDateInputValue(orderConfig.maxDaysAhead)

  return (
    <div>
      <section className="border-b border-line">
        <div className="site-container pt-12 pb-10 sm:pt-16 sm:pb-12">
          <motion.div
            initial="hidden"
            animate="visible"
            variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.08 } } }}
            className="max-w-[44rem]"
          >
            <motion.p variants={fadeUp} className="label-mono text-accent">
              Pesan air minum
            </motion.p>
            <motion.h1 variants={fadeUp} className="display-page mt-5 text-ink">
              Pesan sekarang, ambil atau diantar.
            </motion.h1>
            <motion.p variants={fadeUp} className="lede mt-6">
              Pilih layanan, isi data penerima, lalu kirim. Petugas mengonfirmasi
              ketersediaan dan jadwal sebelum pesanan diproses.
            </motion.p>
            <motion.p variants={fadeUp} className="mt-4 text-[12px] text-muted">
              Sudah pernah memesan?{' '}
              <Link
                to="/pesanan"
                className="font-semibold text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-accent"
              >
                Lacak pesanan
              </Link>
            </motion.p>
          </motion.div>
        </div>
      </section>

      <section className="bg-white">
        <div className="site-container grid gap-12 py-10 pb-28 sm:py-14 lg:grid-cols-[1.12fr_.88fr] lg:gap-16 lg:pb-14">
          <form ref={formRef} onSubmit={handleSubmit} className="space-y-10" noValidate>
            {/* Layanan */}
            <div>
              <div className="mb-4 flex items-baseline justify-between gap-4">
                <h2 className="font-display text-[18px] text-ink">Pilih layanan</h2>
                <span className="label-mono text-[9px] text-muted">Langkah 1</span>
              </div>

              <AsyncBoundary
                loading={products.loading}
                error={products.error}
                onRetry={products.reload}
                isEmpty={productList.length === 0}
                loadingRows={3}
                emptyState={
                  <div className="border border-line bg-paper p-5 text-[13px] leading-6 text-muted">
                    Layanan belum dipublikasikan depot. Hubungi depot untuk
                    memesan langsung.
                  </div>
                }
              >
                <ul className="border-t border-line">
                  {productList.map((product) => {
                    const quantity = quantities[product.id] ?? 0
                    return (
                      <li
                        key={product.id}
                        className={cn(
                          'flex items-center justify-between gap-4 border-b border-line py-4 transition-colors',
                          quantity > 0 && 'bg-mist/50',
                        )}
                      >
                        <div className="min-w-0">
                          <p className="text-[14px] font-medium text-ink">{product.name}</p>
                          {product.description ? (
                            <p className="mt-0.5 max-w-[46ch] text-[11.5px] leading-5 text-muted">
                              {product.description}
                            </p>
                          ) : null}
                          <p className="mt-1 font-mono text-[12px] tabular-nums text-muted">
                            {formatRupiah(product.price)}
                          </p>
                        </div>
                        <QuantityStepper
                          value={quantity}
                          onChange={(value) => setQuantity(product.id, value)}
                          label={product.name}
                        />
                      </li>
                    )
                  })}
                </ul>
              </AsyncBoundary>

              {errors.items ? (
                <p className="mt-2 text-[11.5px] font-medium text-red-700">{errors.items}</p>
              ) : null}
            </div>

            {/* Data penerima */}
            <div>
              <div className="mb-4 flex items-baseline justify-between gap-4">
                <h2 className="font-display text-[18px] text-ink">Data penerima</h2>
                <span className="label-mono text-[9px] text-muted">Langkah 2</span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="order-name">Nama penerima</Label>
                  <Input
                    id="order-name"
                    value={form.customerName}
                    onChange={(event) => setField('customerName', event.target.value)}
                    placeholder="Nama lengkap"
                    autoComplete="name"
                    aria-invalid={Boolean(errors.customerName)}
                  />
                  {errors.customerName ? (
                    <p className="text-[11.5px] font-medium text-red-700">
                      {errors.customerName}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="order-phone">Nomor WhatsApp</Label>
                  <Input
                    id="order-phone"
                    value={form.customerPhone}
                    onChange={(event) => setField('customerPhone', event.target.value)}
                    placeholder="08xxxxxxxxxx"
                    inputMode="tel"
                    autoComplete="tel"
                    aria-invalid={Boolean(errors.customerPhone)}
                  />
                  {errors.customerPhone ? (
                    <p className="text-[11.5px] font-medium text-red-700">
                      {errors.customerPhone}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="mt-5 space-y-2">
                <Label>Cara menerima</Label>
                <div className="grid gap-2 sm:grid-cols-2">
                  <ChoiceCard
                    icon={Bike}
                    title="Diantar"
                    detail={`Ongkos kirim ${formatRupiah(orderConfig.deliveryFee)} per pesanan.`}
                    active={form.fulfillmentType === 'DELIVERY'}
                    onSelect={() => setField('fulfillmentType', 'DELIVERY')}
                  />
                  <ChoiceCard
                    icon={Store}
                    title="Ambil di depot"
                    detail="Tanpa ongkos kirim, siap diambil sesuai jam buka."
                    active={form.fulfillmentType === 'PICKUP'}
                    onSelect={() => setField('fulfillmentType', 'PICKUP')}
                  />
                </div>
              </div>

              {form.fulfillmentType === 'DELIVERY' ? (
                <div className="mt-5 space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="order-address">Alamat pengantaran</Label>
                    <Textarea
                      id="order-address"
                      value={form.address}
                      onChange={(event) => setField('address', event.target.value)}
                      placeholder="Nama jalan, nomor rumah, patokan"
                      rows={2}
                      aria-invalid={Boolean(errors.address)}
                    />
                    {errors.address ? (
                      <p className="text-[11.5px] font-medium text-red-700">{errors.address}</p>
                    ) : null}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="order-distance">Perkiraan jarak dari depot (km)</Label>
                      <Input
                        id="order-distance"
                        type="number"
                        min="0.5"
                        max="30"
                        step="0.5"
                        value={form.distanceKm}
                        onChange={(event) => setField('distanceKm', event.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="order-weather">Kondisi cuaca</Label>
                      <select
                        id="order-weather"
                        value={form.weather}
                        onChange={(event) => setField('weather', event.target.value)}
                        className="h-10 w-full rounded-[2px] border border-line-strong bg-white px-3 text-[13.5px] text-ink"
                      >
                        {DELIVERY_WEATHER_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="order-date">Tanggal (opsional)</Label>
                  <Input
                    id="order-date"
                    type="date"
                    min={todayInputValue()}
                    max={maxDate}
                    value={form.date}
                    onChange={(event) => setField('date', event.target.value)}
                  />
                  <p className="text-[11px] text-muted">
                    Kosongkan jika ingin diproses secepatnya.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="order-time">Jam</Label>
                  <select
                    id="order-time"
                    value={form.time}
                    onChange={(event) => setField('time', event.target.value)}
                    disabled={!form.date}
                    className="h-10 w-full rounded-[2px] border border-line-strong bg-white px-3 text-[13.5px] text-ink disabled:bg-mist disabled:text-muted"
                  >
                    {TIME_SLOTS.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-muted">
                    Jadwal menyesuaikan jam operasional depot.
                  </p>
                </div>
              </div>
            </div>

            {/* Pembayaran */}
            <div>
              <div className="mb-4 flex items-baseline justify-between gap-4">
                <h2 className="font-display text-[18px] text-ink">Pembayaran</h2>
                <span className="label-mono text-[9px] text-muted">Langkah 3</span>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <ChoiceCard
                  icon={Wallet}
                  title="Tunai"
                  detail="Bayar saat pesanan diterima."
                  active={form.paymentMethod === 'TUNAI'}
                  onSelect={() => setField('paymentMethod', 'TUNAI')}
                />
                <ChoiceCard
                  icon={Check}
                  title="Non-tunai"
                  detail="Bayar QRIS setelah pesanan dibuat, atau transfer manual."
                  active={form.paymentMethod === 'NON_TUNAI'}
                  onSelect={() => setField('paymentMethod', 'NON_TUNAI')}
                />
              </div>

              <div className="mt-5 space-y-2">
                <Label htmlFor="order-notes">Catatan (opsional)</Label>
                <Textarea
                  id="order-notes"
                  value={form.notes}
                  onChange={(event) => setField('notes', event.target.value)}
                  placeholder="Misalnya: titip ke resepsionis, galon kosong disiapkan"
                  rows={2}
                  maxLength={500}
                />
              </div>
            </div>

            {submitError ? (
              <div className="border border-red-200 bg-red-50 p-3 text-[12.5px] leading-6 text-red-800" role="alert">
                {submitError}
              </div>
            ) : null}

            <div className="flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
              <p className="max-w-[42ch] text-[11.5px] leading-5 text-muted">
                Pesanan dikirim sebagai permintaan. Petugas mengonfirmasi harga,
                stok, dan jadwal lewat WhatsApp.
              </p>
              <Button
                type="submit"
                size="lg"
                loading={submitting}
                className="hidden shrink-0 sm:inline-flex"
              >
                Kirim pesanan
              </Button>
            </div>
          </form>

          {/* Ringkasan */}
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <div className="border border-line bg-paper">
              <div className="flex items-center gap-2 border-b border-line bg-mist px-4 py-3">
                <ShoppingBasket className="size-4 text-accent" strokeWidth={1.6} aria-hidden="true" />
                <p className="label-mono text-[9.5px] text-ink">Ringkasan pesanan</p>
              </div>

              <div className="px-4 py-4">
                {selectedItems.length === 0 ? (
                  <p className="py-6 text-[12.5px] leading-6 text-muted">
                    Belum ada layanan dipilih. Tambahkan dari daftar di sebelah.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {selectedItems.map((item) => (
                      <li key={item.product.id} className="flex justify-between gap-4 text-[12.5px]">
                        <span className="text-ink-soft">
                          {item.product.name}
                          <span className="ml-1 text-muted">× {item.quantity}</span>
                        </span>
                        <span className="shrink-0 font-mono tabular-nums text-ink">
                          {formatRupiah(item.subtotal)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-4 space-y-2 border-t border-line pt-4 text-[12.5px]">
                  <div className="flex justify-between text-muted">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">{formatRupiah(subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-muted">
                    <span>{form.fulfillmentType === 'DELIVERY' ? 'Ongkos kirim' : 'Ambil sendiri'}</span>
                    <span className="font-mono tabular-nums">
                      {deliveryFee ? formatRupiah(deliveryFee) : 'Gratis'}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-line pt-3 text-[14px] font-medium text-ink">
                    <span>Total</span>
                    <span className="font-mono tabular-nums">{formatRupiah(total)}</span>
                  </div>
                  {form.fulfillmentType === 'DELIVERY' && etaPreview ? (
                    <div className="flex items-start gap-2 border border-brand-200 bg-accent-soft px-3 py-2 text-[11.5px] leading-5 text-accent-dark">
                      <Clock3 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Estimasi tiba <strong>±{etaPreview.estimatedMinutes} menit</strong> (rentang{' '}
                        {etaPreview.minMinutes}–{etaPreview.maxMinutes} mnt).
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="border-t border-line px-4 py-3">
                <p className="flex items-start gap-2 text-[11px] leading-5 text-muted">
                  <Info className="mt-0.5 size-3.5 shrink-0 text-line-strong" strokeWidth={1.6} aria-hidden="true" />
                  Harga mengikuti katalog depot. Ongkos kirim tetap, bukan per
                  kilometer.
                </p>
              </div>
            </div>

            <Link
              to="/faq"
              className="mt-4 inline-flex items-center gap-1.5 text-[12px] font-medium text-ink transition-colors hover:text-accent"
            >
              Ada pertanyaan sebelum memesan?
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </aside>
        </div>
      </section>

      {/* Bar aksi bawah khusus layar kecil, supaya total dan tombol kirim
          selalu terlihat tanpa harus menggulir sampai akhir formulir. */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-[680px] items-center justify-between gap-4">
          <div>
            <p className="label-mono text-[9px] text-muted">Total</p>
            <p className="mt-0.5 font-mono text-[15px] font-medium tabular-nums text-ink">
              {formatRupiah(total)}
            </p>
          </div>
          <Button
            type="button"
            size="lg"
            loading={submitting}
            className="min-w-[150px]"
            onClick={() => formRef.current?.requestSubmit()}
          >
            Kirim pesanan
          </Button>
        </div>
      </div>
    </div>
  )
}
