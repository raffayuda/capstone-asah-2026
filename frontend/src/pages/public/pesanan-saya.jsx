import { motion } from 'framer-motion'
import {
  ArrowRight,
  ArrowUpRight,
  Inbox,
  Search,
  Ticket,
  Trash2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import {
  OrderStatusBadge,
  PaymentStatusBadge,
} from '@/components/status-badges'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, endpoints } from '@/lib/api'
import { formatDateTime, formatRupiah } from '@/lib/format'
import { fadeUp } from '@/lib/motion'
import {
  forgetOrder,
  readStoredOrders,
  rememberOrder,
} from '@/lib/order-storage'

export function PesananSaya() {
  const navigate = useNavigate()
  const [entries, setEntries] = useState(() => readStoredOrders())
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(entries.length > 0)
  const [lookup, setLookup] = useState({ orderNumber: '', customerPhone: '' })
  const [lookupError, setLookupError] = useState(null)
  const [lookingUp, setLookingUp] = useState(false)

  useEffect(() => {
    const list = readStoredOrders()

    if (list.length === 0) return undefined

    let active = true

    Promise.all(
      list.map(async (entry) => {
        try {
          const response = await api.get(`${endpoints.publicOrders}/${entry.orderNumber}`, {
            params: { token: entry.token },
          })
          return { entry, order: response?.data ?? null, error: null }
        } catch (caught) {
          return { entry, order: null, error: caught?.message || 'Tidak dapat dibuka.' }
        }
      }),
    ).then((results) => {
      if (!active) return
      setRows(results)
      setLoading(false)
    })

    return () => {
      active = false
    }
  }, [])

  async function handleLookup(event) {
    event.preventDefault()
    setLookupError(null)

    if (lookup.orderNumber.trim().length < 8) {
      setLookupError('Masukkan nomor pesanan lengkap, misalnya ORD-20261020-ABCDEF.')
      return
    }

    if (lookup.customerPhone.replace(/\D/g, '').length < 9) {
      setLookupError('Masukkan nomor WhatsApp yang dipakai saat memesan.')
      return
    }

    setLookingUp(true)
    try {
      const response = await api.post(`${endpoints.publicOrders}/lookup`, {
        orderNumber: lookup.orderNumber.trim(),
        customerPhone: lookup.customerPhone.trim(),
      })

      const found = response?.data
      rememberOrder({ orderNumber: found.orderNumber, accessToken: found.accessToken })
      toast.success('Pesanan ditemukan.')
      navigate(`/pesanan/${found.orderNumber}?token=${found.accessToken}`, {
        replace: true,
      })
    } catch (caught) {
      setLookupError(caught?.message || 'Pesanan tidak ditemukan.')
    } finally {
      setLookingUp(false)
    }
  }

  function handleForget(orderNumber) {
    forgetOrder(orderNumber)
    setEntries((previous) => previous.filter((row) => row.orderNumber !== orderNumber))
    setRows((previous) => previous.filter((row) => row.entry.orderNumber !== orderNumber))
    toast.success('Pesanan dihapus dari perangkat ini.')
  }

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
              Lacak pesanan
            </motion.p>
            <motion.h1 variants={fadeUp} className="display-page mt-5 text-ink">
              Pesanan Anda.
            </motion.h1>
            <motion.p variants={fadeUp} className="lede mt-6">
              Pesanan yang dibuat dari perangkat ini tersimpan otomatis. Kalau
              Anda memesan dari perangkat lain, cari dengan nomor pesanan dan
              nomor WhatsApp.
            </motion.p>
          </motion.div>
        </div>
      </section>

      <section className="bg-white">
        <div className="site-container grid gap-10 py-10 sm:py-14 lg:grid-cols-[1.12fr_.88fr] lg:gap-16">
          <div>
            <div className="mb-4 flex items-baseline justify-between gap-4">
              <h2 className="font-display text-[18px] text-ink">Di perangkat ini</h2>
              <span className="label-mono text-[9px] text-muted">
                {entries.length} pesanan
              </span>
            </div>

            {loading ? (
              <div className="space-y-3">
                {[0, 1].map((row) => (
                  <div key={row} className="h-28 animate-pulse border border-line bg-mist" />
                ))}
              </div>
            ) : rows.length === 0 ? (
              <div className="border border-dashed border-line-strong bg-paper px-5 py-10">
                <span className="grid size-9 place-items-center border border-line bg-white text-muted">
                  <Inbox className="size-4" strokeWidth={1.6} aria-hidden="true" />
                </span>
                <p className="mt-4 font-display text-[15px] text-ink">
                  Belum ada pesanan tersimpan
                </p>
                <p className="mt-1 max-w-[46ch] text-[12.5px] leading-6 text-muted">
                  Pesanan yang dibuat dari browser ini akan muncul di sini. Untuk
                  pesanan lama atau dari perangkat lain, gunakan formulir di
                  samping.
                </p>
                <Button asChild size="sm" className="mt-5">
                  <Link to="/pesan">
                    Buat pesanan
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            ) : (
              <ul className="space-y-3">
                {rows.map(({ entry, order, error }) => (
                  <li key={entry.orderNumber} className="border border-line bg-white">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line bg-mist/60 px-4 py-3">
                      <div className="min-w-0">
                        <p className="font-mono text-[12px] font-medium text-ink">
                          {entry.orderNumber}
                        </p>
                        <p className="mt-0.5 text-[10.5px] text-muted">
                          Disimpan {formatDateTime(entry.createdAt)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {order ? (
                          <>
                            <OrderStatusBadge status={order.status} />
                            <PaymentStatusBadge status={order.paymentStatus} />
                          </>
                        ) : null}
                      </div>
                    </div>

                    {error ? (
                      <div className="flex items-center justify-between gap-3 px-4 py-3">
                        <p className="text-[11.5px] text-muted">
                          Tautan tidak dapat dibuka. Cari ulang memakai nomor
                          pesanan dan nomor WhatsApp.
                        </p>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleForget(entry.orderNumber)}
                          aria-label={`Hapus ${entry.orderNumber}`}
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>
                      </div>
                    ) : order ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                        <div>
                          <p className="text-[12px] text-ink">
                            {order.customerName || 'Tanpa nama'} ·{' '}
                            {formatRupiah(order.totalAmount)}
                          </p>
                          <p className="mt-0.5 text-[10.5px] text-muted">
                            {order.items.length} layanan ·{' '}
                            {order.address ? 'Diantar' : 'Ambil di depot'}
                          </p>
                        </div>
                        <Button asChild size="sm" variant="outline">
                          <Link to={`/pesanan/${order.orderNumber}?token=${entry.token}`}>
                            Buka status
                            <ArrowUpRight aria-hidden="true" />
                          </Link>
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <aside className="lg:sticky lg:top-24 lg:self-start">
            <div className="border border-line bg-paper">
              <div className="flex items-center gap-2 border-b border-line bg-mist px-4 py-3">
                <Ticket className="size-4 text-accent" strokeWidth={1.6} aria-hidden="true" />
                <p className="label-mono text-[9.5px] text-ink">Cari pesanan</p>
              </div>

              <form onSubmit={handleLookup} className="space-y-4 px-4 py-4">
                <div className="space-y-2">
                  <Label htmlFor="lookup-number">Nomor pesanan</Label>
                  <Input
                    id="lookup-number"
                    value={lookup.orderNumber}
                    onChange={(event) =>
                      setLookup((previous) => ({ ...previous, orderNumber: event.target.value }))
                    }
                    placeholder="ORD-20261020-ABCDEF"
                    className="font-mono text-[12.5px] uppercase"
                    autoComplete="off"
                    spellCheck="false"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="lookup-phone">Nomor WhatsApp</Label>
                  <Input
                    id="lookup-phone"
                    value={lookup.customerPhone}
                    onChange={(event) =>
                      setLookup((previous) => ({ ...previous, customerPhone: event.target.value }))
                    }
                    placeholder="08xxxxxxxxxx"
                    inputMode="tel"
                    autoComplete="tel"
                  />
                </div>

                {lookupError ? (
                  <p className="text-[11.5px] leading-5 font-medium text-red-700" role="alert">
                    {lookupError}
                  </p>
                ) : null}

                <Button type="submit" className="w-full" loading={lookingUp}>
                  <Search aria-hidden="true" />
                  Cari pesanan
                </Button>

                <p className="text-[10.5px] leading-5 text-muted">
                  Nomor pesanan ada pada pesan WhatsApp konfirmasi atau di akhir
                  halaman setelah Anda memesan.
                </p>
              </form>
            </div>

            <p className="mt-4 text-[11px] leading-5 text-muted">
              Kami juga mengirim tautan status ke WhatsApp Anda setiap kali status
              pesanan berubah, selama layanan WhatsApp depot aktif.
            </p>
          </aside>
        </div>
      </section>
    </div>
  )
}
