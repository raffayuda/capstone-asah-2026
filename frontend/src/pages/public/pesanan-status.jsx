import { motion } from 'framer-motion'
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Copy,
  MapPin,
  MessageCircle,
  Phone,
  QrCode,
  RefreshCw,
  Repeat2,
  Share2,
  UploadCloud,
  Wallet,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'

import { ErrorState, LoadingState } from '@/components/state-blocks'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  FulfillmentBadge,
  OrderStatusBadge,
  PaymentStatusBadge,
} from '@/components/status-badges'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints, mediaUrl } from '@/lib/api'
import { getProofVisionWarning } from '@/lib/constants'
import { formatDateTime, formatRupiah } from '@/lib/format'
import { fadeUp } from '@/lib/motion'
import { readStoredToken, rememberOrder } from '@/lib/order-storage'
import { cn } from '@/lib/utils'

const MAX_PROOF_BYTES = 5 * 1024 * 1024
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

const EVENT_LABEL = {
  BUKTI_DIUPLOAD: 'Bukti pembayaran diunggah',
  BUKTI_DIVERIFIKASI: 'Pembayaran diverifikasi',
  BUKTI_DITOLAK: 'Bukti pembayaran ditolak',
  TAUTAN_PEMBAYARAN_DIBUAT: 'Tautan pembayaran QRIS dibuat',
  PEMBAYARAN_DITERIMA: 'Pembayaran QRIS diterima',
  PEMBAYARAN_GAGAL: 'Pembayaran gagal',
  PEMBAYARAN_KEDALUWARSA: 'Tautan pembayaran kedaluwarsa',
  PESANAN_ULANG: 'Pesanan ulang dibuat',
  PESANAN_DIUBAH: 'Detail pesanan diperbarui',
  LANGGANAN_DIBUAT: 'Langganan dibuat',
}

function Timeline({ events }) {
  return (
    <ol className="relative mt-2 space-y-5 pl-6">
      <span
        aria-hidden="true"
        className="absolute top-2 bottom-2 left-[5px] w-px bg-line"
      />
      {events.map((event) => (
        <li key={event.id} className="relative">
          <span
            aria-hidden="true"
            className={cn(
              'absolute top-1 -left-[22px] size-2.5 border',
              event.status === 'SELESAI' || event.status === 'BUKTI_DIVERIFIKASI'
                ? 'border-accent bg-accent'
                : event.status === 'DIBATALKAN' || event.status === 'BUKTI_DITOLAK'
                  ? 'border-red-400 bg-red-400'
                  : 'border-line-strong bg-white',
            )}
          />
          <p className="text-[13px] font-medium text-ink">
            {EVENT_LABEL[event.status] ?? labelForStatus(event.status)}
          </p>
          {event.note ? (
            <p className="mt-0.5 text-[11.5px] leading-5 text-muted">{event.note}</p>
          ) : null}
          <p className="mt-0.5 font-mono text-[10px] text-muted">
            {formatDateTime(event.createdAt)}
          </p>
        </li>
      ))}
    </ol>
  )
}

function labelForStatus(status) {
  const map = {
    BARU: 'Pesanan diterima',
    DIKONFIRMASI: 'Pesanan dikonfirmasi',
    DIPROSES: 'Pesanan diproses',
    SELESAI: 'Pesanan selesai',
    DIBATALKAN: 'Pesanan dibatalkan',
  }
  return map[status] ?? status
}

export function PesananStatus() {
  const { orderNumber } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const tokenFromUrl = searchParams.get('token')
  const justCreated = searchParams.get('baru') === '1'
  const paidReturn = searchParams.get('paid') === '1'

  const [token] = useState(() => tokenFromUrl || readStoredToken(orderNumber))
  const [uploading, setUploading] = useState(false)
  const [busyAction, setBusyAction] = useState('')
  const [interval, setIntervalDays] = useState('7')
  const fileInputRef = useRef(null)

  // Tautan yang dibuka dari WhatsApp juga diingat di perangkat ini, supaya
  // pelanggan bisa kembali tanpa harus mencari pesan lama.
  useEffect(() => {
    if (orderNumber && token) {
      rememberOrder({ orderNumber, accessToken: token })
    }
  }, [orderNumber, token])

  const orderResource = useApiResource(
    ({ signal }) =>
      api.get(`${endpoints.publicOrders}/${orderNumber}`, {
        signal,
        params: { token },
      }),
    [orderNumber, token],
    { enabled: Boolean(token) },
  )

  const profile = useApiResource(({ signal }) =>
    api.get(endpoints.publicProfile, { signal }),
  )

  const orderConfig = useApiResource(({ signal }) =>
    api.get(endpoints.publicOrderConfig, { signal }),
  )

  const order = orderResource.data?.data ?? null
  const depot = profile.data?.data ?? null
  const qrisMerchantName = orderConfig.data?.data?.qrisMerchantName || 'RAFFA NAGOK'
  const qrisVersion = orderConfig.data?.data?.qrisVersion
  const qrisSrc = `${mediaUrl(endpoints.publicQris)}${qrisVersion ? `?v=${qrisVersion}` : ''}`
  const paymentSettled = order?.paymentStatus === 'LUNAS'
  const proofWarning = getProofVisionWarning(order?.proof)

  // Setelah kembali dari halaman pembayaran, webhook mungkin belum sampai.
  // Lakukan beberapa kali penyegaran agar status berubah tanpa reload manual.
  useEffect(() => {
    if (!paidReturn || paymentSettled) return undefined

    let attempts = 0
    const timer = setInterval(() => {
      attempts += 1
      if (attempts > 12) {
        clearInterval(timer)
        return
      }
      orderResource.reload()
    }, 4000)

    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paidReturn, paymentSettled])

  const contactHref =
    depot?.whatsapp
      ? `https://wa.me/${String(depot.whatsapp).replace(/\D/g, '').replace(/^0/, '62')}`
      : depot?.phone
        ? `tel:${depot.phone}`
        : null

  const proofUrl = token
    ? `${mediaUrl(`${endpoints.publicOrders}/${orderNumber}/proof`)}?token=${token}`
    : null

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast.success('Tautan status disalin. Simpan untuk membuka pesanan ini lagi.')
    } catch {
      toast.error('Gagal menyalin tautan. Salin alamat dari address bar browser.')
    }
  }

  function handleShare() {
    const text = `Status pesanan ${orderNumber}: ${window.location.href}`
    window.open(
      `https://wa.me/?text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer',
    )
  }

  async function handleProof(event) {
    const file = event.target.files?.[0]
    event.target.value = ''

    if (!file) return

    if (!ACCEPTED_TYPES.includes(file.type)) {
      toast.error('Format bukti harus JPEG, PNG, atau WebP.')
      return
    }

    if (file.size > MAX_PROOF_BYTES) {
      toast.error('Ukuran bukti maksimal 5 MB.')
      return
    }

    setUploading(true)
    try {
      const formData = new FormData()
      formData.append('proof', file)
      const uploadRes = await api.upload(`${endpoints.publicOrders}/${orderNumber}/proof`, formData, {
        params: { token },
      })
      const uploadWarning = getProofVisionWarning(uploadRes?.data?.proof)
      if (uploadWarning?.kind === 'BUKAN_STRUK') {
        toast.warning(
          'Foto terdeteksi bukan bukti transfer/QRIS. Silakan unggah ulang foto struk pembayaran yang benar.',
        )
      } else if (uploadWarning?.kind === 'NOMINAL_BEDA') {
        toast.warning(
          'Nominal pada bukti transfer tampak berbeda dari total pesanan. Mohon periksa kembali.',
        )
      } else {
        toast.success('Bukti pembayaran terkirim. Menunggu verifikasi depot.')
      }
      await orderResource.reload()
    } catch (caught) {
      toast.error(caught?.message || 'Gagal mengunggah bukti pembayaran.')
    } finally {
      setUploading(false)
    }
  }

  async function handleRepeat() {
    setBusyAction('repeat')
    try {
      const response = await api.post(
        `${endpoints.publicOrders}/${orderNumber}/repeat`,
        undefined,
        { params: { token } },
      )
      const created = response?.data
      toast.success(`Pesanan baru ${created.orderNumber} dibuat.`)
      navigate(`/pesanan/${created.orderNumber}?token=${created.accessToken}&baru=1`, {
        replace: true,
      })
    } catch (caught) {
      toast.error(caught?.message || 'Gagal membuat pesanan ulang.')
    } finally {
      setBusyAction('')
    }
  }

  async function handleSubscribe() {
    setBusyAction('subscribe')
    try {
      const response = await api.post(
        `${endpoints.publicOrders}/${orderNumber}/subscribe`,
        { intervalDays: Number(interval) },
        { params: { token } },
      )
      const subscription = response?.data
      toast.success(
        `Langganan aktif. Pesanan berikutnya ${formatDateTime(subscription.nextRunAt)}.`,
      )
    } catch (caught) {
      toast.error(caught?.message || 'Gagal membuat langganan.')
    } finally {
      setBusyAction('')
    }
  }

  if (!token) {
    return (
      <div className="site-container py-16">
        <div className="mx-auto max-w-[520px] border border-line bg-white p-8">
          <p className="label-mono text-accent">Tautan tidak lengkap</p>
          <h1 className="display-section mt-4 text-[28px] leading-tight text-ink">
            Token pesanan tidak ditemukan
          </h1>
          <p className="mt-3 text-[13.5px] leading-7 text-muted">
            Buka kembali tautan status yang dikirim setelah memesan, atau lihat
            pesanan terakhir dari perangkat ini. Nomor pesanan saja tidak cukup
            untuk menjaga privasi data.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button asChild>
              <Link to="/pesan">Buat pesanan baru</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/pesanan">Lacak pesanan</Link>
            </Button>
            <Button asChild variant="ghost">
              <Link to="/">Kembali ke beranda</Link>
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div>
      <section className="border-b border-line">
        <div className="site-container pt-10 pb-8 sm:pt-12 sm:pb-10">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-[12px] text-muted transition-colors hover:text-ink"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Beranda
          </Link>

          {orderResource.loading ? (
            <div className="mt-6 max-w-md">
              <LoadingState rows={2} />
            </div>
          ) : null}

          {!orderResource.loading && orderResource.error ? (
            <div className="mt-6 max-w-xl">
              <ErrorState error={orderResource.error} onRetry={orderResource.reload} />
              <p className="mt-4 text-[12.5px] leading-6 text-muted">
                Jika tautan berasal dari pesan lama, buat pesanan baru untuk
                melanjutkan.
              </p>
              <Button asChild variant="outline" size="sm" className="mt-3">
                <Link to="/pesan">Buat pesanan</Link>
              </Button>
            </div>
          ) : null}

          {order ? (
            <motion.div
              initial="hidden"
              animate="visible"
              variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.07 } } }}
              className="mt-6"
            >
              <motion.p variants={fadeUp} className="label-mono text-accent">
                Status pesanan
              </motion.p>
              <motion.div
                variants={fadeUp}
                className="mt-3 flex flex-wrap items-center gap-3"
              >
                <h1 className="font-mono text-[26px] font-medium tracking-tight text-ink sm:text-[32px]">
                  {order.orderNumber}
                </h1>
                <OrderStatusBadge status={order.status} />
                <PaymentStatusBadge status={order.paymentStatus} />
              </motion.div>
              <motion.p variants={fadeUp} className="mt-3 text-[12.5px] text-muted">
                Dibuat {formatDateTime(order.createdAt)} · {order.items.length} layanan ·{' '}
                {formatRupiah(order.totalAmount)}
              </motion.p>
              <motion.div variants={fadeUp} className="mt-4 flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={handleCopyLink}>
                  <Copy aria-hidden="true" />
                  Salin tautan
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={handleShare}>
                  <Share2 aria-hidden="true" />
                  Bagikan
                </Button>
                <Button asChild variant="ghost" size="sm">
                  <Link to="/pesanan">Semua pesanan</Link>
                </Button>
              </motion.div>

              {paidReturn && !paymentSettled ? (
                <motion.div
                  variants={fadeUp}
                  className="mt-4 flex items-start gap-2 border border-brand-200 bg-accent-soft px-3 py-2 text-[11.5px] leading-5 text-accent-dark"
                >
                  <RefreshCw
                    className="mt-0.5 size-3.5 shrink-0 animate-spin"
                    aria-hidden="true"
                  />
                  Pembayaran diterima. Menunggu konfirmasi gateway, status akan
                  diperbarui otomatis.
                </motion.div>
              ) : null}
            </motion.div>
          ) : null}
        </div>
      </section>

      {order ? (
        <section className="bg-white">
          <div className="site-container grid gap-10 py-10 sm:py-14 lg:grid-cols-[1.12fr_.88fr] lg:gap-14">
            <div className="space-y-8">
              {justCreated ? (
                <div className="flex items-start gap-3 border border-brand-200 bg-accent-soft p-4">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
                  <div>
                    <p className="text-[13px] font-medium text-accent-dark">
                      Pesanan berhasil dikirim
                    </p>
                    <p className="mt-1 text-[12px] leading-6 text-ink-soft">
                      Simpan halaman ini. Petugas akan menghubungi nomor WhatsApp
                      Anda untuk konfirmasi stok, harga, dan jadwal.
                    </p>
                  </div>
                </div>
              ) : null}

              <div>
                <h2 className="font-display text-[17px] text-ink">Perjalanan pesanan</h2>
                <Timeline events={order.events ?? []} />
              </div>

              <div>
                <h2 className="font-display text-[17px] text-ink">Rincian layanan</h2>
                <ul className="mt-3 border-t border-line">
                  {order.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-baseline justify-between gap-4 border-b border-line py-3"
                    >
                      <span className="text-[13.5px] text-ink">
                        {item.productNameSnapshot}
                        <span className="ml-2 text-[11.5px] text-muted">
                          × {item.quantity}
                        </span>
                      </span>
                      <span className="font-mono text-[12.5px] tabular-nums text-ink">
                        {formatRupiah(item.subtotal)}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 space-y-2 text-[12.5px]">
                  <div className="flex justify-between text-muted">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">
                      {formatRupiah(order.subtotal ?? 0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted">
                    <span>
                      {order.fulfillmentType === 'DELIVERY' ? 'Ongkos kirim' : 'Ambil di depot'}
                    </span>
                    <span className="font-mono tabular-nums">
                      {order.deliveryFee ? formatRupiah(order.deliveryFee) : 'Gratis'}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-line pt-3 text-[14px] font-medium text-ink">
                    <span>Total</span>
                    <span className="font-mono tabular-nums">
                      {formatRupiah(order.totalAmount)}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <h2 className="font-display text-[17px] text-ink">Penerimaan</h2>
                <dl className="mt-3 border-t border-line">
                  <div className="grid gap-1 border-b border-line py-3 sm:grid-cols-[150px_1fr] sm:gap-6">
                    <dt className="label-mono text-muted">Cara terima</dt>
                    <dd className="text-[13.5px] text-ink">
                      <FulfillmentBadge type={order.fulfillmentType} />
                    </dd>
                  </div>
                  {order.address ? (
                    <div className="grid gap-1 border-b border-line py-3 sm:grid-cols-[150px_1fr] sm:gap-6">
                      <dt className="label-mono text-muted">Alamat</dt>
                      <dd className="text-[13.5px] leading-6 text-ink">{order.address}</dd>
                    </div>
                  ) : null}
                  {order.scheduledAt ? (
                    <div className="grid gap-1 border-b border-line py-3 sm:grid-cols-[150px_1fr] sm:gap-6">
                      <dt className="label-mono text-muted">Jadwal</dt>
                      <dd className="text-[13.5px] text-ink">
                        {formatDateTime(order.scheduledAt)}
                      </dd>
                    </div>
                  ) : null}
                  <div className="grid gap-1 border-b border-line py-3 sm:grid-cols-[150px_1fr] sm:gap-6">
                    <dt className="label-mono text-muted">Penerima</dt>
                    <dd className="text-[13.5px] text-ink">
                      {order.customerName || 'Tanpa nama'} · {order.customerPhone}
                    </dd>
                  </div>
                  {order.notes ? (
                    <div className="grid gap-1 border-b border-line py-3 sm:grid-cols-[150px_1fr] sm:gap-6">
                      <dt className="label-mono text-muted">Catatan</dt>
                      <dd className="text-[13.5px] leading-6 text-ink">{order.notes}</dd>
                    </div>
                  ) : null}
                </dl>
              </div>
            </div>

            <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
              <div className="border border-line bg-paper">
                <div className="flex items-center gap-2 border-b border-line bg-mist px-4 py-3">
                  <Wallet className="size-4 text-accent" strokeWidth={1.6} aria-hidden="true" />
                  <p className="label-mono text-[9.5px] text-ink">Pembayaran</p>
                </div>

                <div className="space-y-3 px-4 py-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[12.5px] text-muted">Metode</span>
                    <span className="text-[12.5px] font-medium text-ink">
                      {order.paymentMethod === 'NON_TUNAI' ? 'Non-tunai' : 'Tunai'}
                    </span>
                  </div>

                  {order.paymentStatus === 'LUNAS' ? (
                    <div className="flex items-start gap-2 border border-brand-200 bg-accent-soft p-3 text-[11.5px] leading-5 text-accent-dark">
                      <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                      Pembayaran sudah diterima depot.
                    </div>
                  ) : order.paymentMethod === 'TUNAI' ? (
                    <p className="text-[11.5px] leading-5 text-muted">
                      Bayar tunai saat pesanan diterima atau diambil di depot.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
                        <div className="flex items-center gap-2 mb-3">
                          <QrCode className="size-4 text-accent" aria-hidden="true" />
                          <span className="text-xs font-semibold text-ink">
                            Pembayaran QRIS Depot
                          </span>
                        </div>

                        <div className="flex flex-col items-center justify-center rounded-lg border border-line bg-white p-3">
                          <img
                            src={qrisSrc}
                            alt={`QRIS Depot Air Minum (A/N ${qrisMerchantName})`}
                            onError={(event) => {
                              if (event.currentTarget.dataset.fallbackApplied) return
                              event.currentTarget.dataset.fallbackApplied = '1'
                              event.currentTarget.src = '/qris.png'
                            }}
                            className="max-w-[210px] w-full h-auto rounded object-contain"
                          />
                          <p className="mt-2 text-center text-xs font-bold text-ink">
                            A/N: {qrisMerchantName}
                          </p>
                          <p className="mt-0.5 text-center text-[10.5px] text-muted">
                            Scan menggunakan m-banking atau e-wallet (BCA, Mandiri, BRI, GoPay, OVO, DANA, dll).
                          </p>
                        </div>

                        <div className="mt-3 rounded border border-brand-100 bg-brand-50/70 p-2.5 text-center">
                          <span className="text-[10px] uppercase font-mono tracking-wider text-muted block">
                            Total Tagihan
                          </span>
                          <span className="text-base font-bold text-brand-700">
                            {formatRupiah(order.totalAmount || 0)}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-3">
                        <div>
                          <p className="label-mono text-[9px] text-muted">
                            Unggah Bukti Pembayaran
                          </p>
                          <p className="mt-1 text-[11.5px] leading-5 text-muted">
                            Setelah melakukan pembayaran QRIS di atas, silakan unggah foto atau screenshot bukti transfer Anda di bawah ini agar pesanan segera diverifikasi oleh petugas depot.
                          </p>
                        </div>

                        {order.proof ? (
                          <div className="border border-line bg-white p-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11.5px] font-medium text-ink">
                                Bukti terunggah
                              </span>
                              <PaymentStatusBadge status={order.paymentStatus} />
                            </div>
                            {proofUrl ? (
                              <a
                                href={proofUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-2 inline-flex items-center gap-1.5 text-[11.5px] font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-accent"
                              >
                                Lihat bukti
                                <ArrowUpRight className="size-3" aria-hidden="true" />
                              </a>
                            ) : null}
                            {order.proof.verificationStatus === 'REJECTED' ? (
                              <Alert variant="destructive" className="mt-2">
                                <AlertTitle>Bukti pembayaran ditolak depot</AlertTitle>
                                <AlertDescription>
                                  {order.proof.note || 'Silakan unggah ulang foto bukti transfer yang jelas dan sesuai nominal tagihan.'}
                                </AlertDescription>
                              </Alert>
                            ) : proofWarning?.kind === 'BUKAN_STRUK' ? (
                              <Alert variant="destructive" className="mt-2">
                                <AlertTitle>Foto terdeteksi bukan bukti pembayaran</AlertTitle>
                                <AlertDescription>
                                  <p>{proofWarning.note}</p>
                                  <p className="mt-1 font-medium">
                                    Silakan tekan tombol &quot;Ganti bukti&quot; di bawah untuk mengunggah foto struk transfer atau QRIS yang benar.
                                  </p>
                                </AlertDescription>
                              </Alert>
                            ) : proofWarning?.kind === 'NOMINAL_BEDA' ? (
                              <Alert variant="warning" className="mt-2">
                                <AlertTitle>Nominal bukti tampak berbeda dari tagihan</AlertTitle>
                                <AlertDescription>
                                  {proofWarning.note}
                                </AlertDescription>
                              </Alert>
                            ) : proofWarning?.kind === 'COCOK' ? (
                              <p className="mt-2 text-[11px] leading-5 text-emerald-700">
                                {proofWarning.note}
                              </p>
                            ) : null}
                          </div>
                        ) : null}

                        {order.status !== 'SELESAI' && order.status !== 'DIBATALKAN' ? (
                          <div>
                            <Label htmlFor="proof-file" className="sr-only">
                              Unggah bukti pembayaran
                            </Label>
                            <input
                              ref={fileInputRef}
                              id="proof-file"
                              type="file"
                              accept={ACCEPTED_TYPES.join(',')}
                              onChange={handleProof}
                              className="sr-only"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              className="w-full"
                              loading={uploading}
                              onClick={() => fileInputRef.current?.click()}
                            >
                              <UploadCloud aria-hidden="true" />
                              {order.proof ? 'Ganti bukti' : 'Unggah bukti'}
                            </Button>
                            <p className="mt-2 text-[10.5px] text-muted">
                              JPEG, PNG, atau WebP. Maksimal 5 MB.
                            </p>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="border border-line bg-white">
                <div className="border-b border-line px-4 py-3">
                  <p className="label-mono text-[9.5px] text-ink">Aksi cepat</p>
                </div>
                <div className="space-y-2 px-4 py-4">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full justify-start"
                    onClick={handleRepeat}
                    loading={busyAction === 'repeat'}
                  >
                    <Repeat2 aria-hidden="true" />
                    Pesan lagi
                  </Button>

                  {order.status !== 'DIBATALKAN' ? (
                    <div className="space-y-2 border-t border-line pt-3">
                      <Label htmlFor="subscribe-interval" className="text-[11.5px]">
                        Langganan rutin
                      </Label>
                      <div className="flex gap-2">
                        <select
                          id="subscribe-interval"
                          value={interval}
                          onChange={(event) => setIntervalDays(event.target.value)}
                          className="h-10 flex-1 rounded-[2px] border border-line-strong bg-white px-2 text-[12.5px] text-ink"
                        >
                          <option value="7">Setiap 7 hari</option>
                          <option value="14">Setiap 14 hari</option>
                          <option value="30">Setiap 30 hari</option>
                        </select>
                        <Button
                          type="button"
                          loading={busyAction === 'subscribe'}
                          onClick={handleSubscribe}
                        >
                          Aktifkan
                        </Button>
                      </div>
                      <p className="text-[10.5px] leading-5 text-muted">
                        Petugas membuat pesanan otomatis saat jatuh tempo, setelah
                        stok dikonfirmasi.
                      </p>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="border border-line bg-paper p-4">
                <p className="label-mono text-[9.5px] text-muted">Butuh bantuan?</p>
                <p className="mt-2 text-[11.5px] leading-5 text-muted">
                  Hubungi depot untuk mengubah alamat, jadwal, atau metode
                  pembayaran.
                </p>
                <div className="mt-3 flex flex-col gap-2">
                  {contactHref ? (
                    <Button asChild size="sm">
                      <a href={contactHref} target="_blank" rel="noreferrer">
                        <MessageCircle aria-hidden="true" />
                        Hubungi depot
                      </a>
                    </Button>
                  ) : (
                    <Button asChild size="sm" variant="outline">
                      <Link to="/tentang-kami">Hubungi depot</Link>
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => orderResource.reload()}
                  >
                    <RefreshCw aria-hidden="true" />
                    Muat ulang status
                  </Button>
                </div>

                {depot?.phone || depot?.address ? (
                  <ul className="mt-4 space-y-2 border-t border-line pt-3 text-[11px] text-muted">
                    {depot?.phone ? (
                      <li className="flex items-center gap-2">
                        <Phone className="size-3.5 text-line-strong" aria-hidden="true" />
                        {depot.phone}
                      </li>
                    ) : null}
                    {depot?.address ? (
                      <li className="flex items-start gap-2">
                        <MapPin className="mt-px size-3.5 shrink-0 text-line-strong" aria-hidden="true" />
                        {depot.address}
                      </li>
                    ) : null}
                  </ul>
                ) : null}
              </div>

              <div className="flex items-center gap-2 text-[10.5px] text-muted">
                <Clock3 className="size-3.5 text-line-strong" aria-hidden="true" />
                Status diperbarui otomatis saat petugas memproses pesanan.
              </div>
            </aside>
          </div>
        </section>
      ) : null}
    </div>
  )
}
