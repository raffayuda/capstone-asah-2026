import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight,
  ArrowUpRight,
  Droplets,
  HelpCircle,
  MapPin,
  MessagesSquare,
  Plus,
  ReceiptText,
  Wallet,
} from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import {
  ArrowLink,
  InfoRow,
  Photo,
  Reveal,
  SectionHead,
} from '@/components/public-ui'
import { AsyncBoundary } from '@/components/state-blocks'
import { Button } from '@/components/ui/button'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints } from '@/lib/api'
import { OPENING_HOURS_DAYS } from '@/lib/constants'
import { formatRupiah } from '@/lib/format'
import { fadeUp, stagger } from '@/lib/motion'

const principles = [
  {
    icon: Droplets,
    title: 'Galon dibersihkan',
    detail:
      'Pencucian galon dilakukan sebelum pengisian, bukan sekadar dibilas setelahnya.',
  },
  {
    icon: ReceiptText,
    title: 'Harga terbuka',
    detail:
      'Harga layanan dipublikasikan di halaman ini dan di depan petugas, tanpa biaya tersembunyi.',
  },
  {
    icon: Wallet,
    title: 'Tunai atau non-tunai',
    detail:
      'Kedua metode diterima dan dicatat pada transaksi yang sama, lengkap dengan bukti bayar.',
  },
  {
    icon: MessagesSquare,
    title: 'Bisa langsung bertanya',
    detail:
      'Petugas membantu soal wadah, takaran, atau kebutuhan jumlah besar sebelum Anda memutuskan.',
  },
]

const refillSteps = [
  {
    title: 'Bawa galon',
    detail: 'Datang dengan galon kosong, ukuran apa pun yang biasa Anda pakai.',
  },
  {
    title: 'Pilih layanan',
    detail: 'Petugas menjelaskan pilihan isi ulang beserta harga yang berlaku.',
  },
  {
    title: 'Proses pengisian',
    detail: 'Galon dibersihkan lebih dulu, lalu diisi air minum di tempat.',
  },
  {
    title: 'Bayar dan pulang',
    detail: 'Selesaikan pembayaran tunai atau non-tunai, galon siap dibawa.',
  },
]

function FaqItem({ item }) {
  const [open, setOpen] = useState(false)

  return (
    <div className="border-b border-line">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="group flex w-full items-start justify-between gap-6 py-5 text-left"
      >
        <span className="flex items-start gap-3 text-[15px] font-medium text-ink transition-colors group-hover:text-accent">
          <HelpCircle
            className="mt-0.5 size-4 shrink-0 text-line-strong transition-colors group-hover:text-accent"
            strokeWidth={1.6}
            aria-hidden="true"
          />
          {item.question}
        </span>
        <motion.span
          animate={{ rotate: open ? 45 : 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="mt-0.5 shrink-0 text-accent"
        >
          <Plus className="size-4" strokeWidth={1.8} aria-hidden="true" />
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            key="answer"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <p className="max-w-[64ch] pb-5 pl-7 text-[13.5px] leading-7 text-muted">
              {item.answer}
            </p>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}

function PriceLedger({ services }) {
  return (
    <ul className="border-y border-line">
      {services.slice(0, 4).map((service) => (
        <li key={service.id} className="border-b border-line last:border-b-0">
          <Link
            to={`/pesan?layanan=${service.id}`}
            className="group grid grid-cols-[1fr_auto_1rem] items-baseline gap-5 py-6 transition-colors hover:bg-mist/70 sm:py-7"
          >
            <span className="min-w-0">
              <span className="block font-display text-[19px] tracking-tight text-ink transition-colors group-hover:text-accent sm:text-[21px]">
                {service.name}
              </span>
              {service.description ? (
                <span className="mt-1.5 block max-w-[58ch] text-[13px] leading-6 text-muted">
                  {service.description}
                </span>
              ) : null}
            </span>
            <span className="shrink-0 text-right">
              <span className="label-mono block text-[9px] text-muted">Mulai</span>
              <span className="mt-1.5 block font-mono text-[16px] font-medium tracking-tight text-ink tabular-nums sm:text-[17px]">
                {formatRupiah(service.price)}
              </span>
            </span>
            <ArrowRight
              className="size-4 self-center text-line-strong transition-all group-hover:translate-x-0.5 group-hover:text-accent"
              aria-hidden="true"
            />
          </Link>
        </li>
      ))}
    </ul>
  )
}

export function Beranda() {
  const products = useApiResource(({ signal }) =>
    api.get(endpoints.publicProducts, { signal }),
  )
  const profile = useApiResource(({ signal }) =>
    api.get(endpoints.publicProfile, { signal }),
  )
  const faqs = useApiResource(({ signal }) =>
    api.get(endpoints.publicFaqs, { signal }),
  )

  const services = products.data?.data ?? []
  const depot = profile.data?.data ?? null
  const questions = (faqs.data?.data ?? []).slice(0, 3)

  const lowestPrice = services.length
    ? Math.min(...services.map((service) => Number(service.price) || 0))
    : null

  const todayName = OPENING_HOURS_DAYS[(new Date().getDay() + 6) % 7]
  const todayHours = depot?.openingHours?.[todayName] || null
  const hasAddress = Boolean(depot?.address)
  const hasContact = Boolean(depot?.address || depot?.phone || todayHours)

  const mapQuery = depot?.address || depot?.name || 'Depot Air Minum Tirta Mandiri'
  const mapEmbedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&output=embed`
  const mapDirectionsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`

  const summaryRows = [
    {
      label: 'Harga mulai',
      value: lowestPrice ? formatRupiah(lowestPrice) : 'Tanyakan',
      hint: 'Harga dapat berubah',
    },
    {
      label: 'Jam hari ini',
      value: todayHours || 'Tanyakan ke depot',
      hint: todayName,
    },
    {
      label: 'Lokasi',
      value: depot?.address || 'Belum diisi',
      hint: hasAddress ? 'Alamat lengkap di bawah' : 'Tanyakan lewat kontak',
    },
    {
      label: 'Pembayaran',
      value: 'Tunai atau non-tunai',
      hint: 'Bukti bayar dicatat',
    },
  ]

  return (
    <>
      {/* 1. Hero */}
      <section className="border-b border-line">
        <div className="site-container pt-12 pb-14 sm:pt-16 lg:pt-20 lg:pb-20">
          <div className="grid items-center gap-12 lg:grid-cols-[1.05fr_.95fr] lg:gap-16">
            <motion.div
              initial="hidden"
              animate="visible"
              variants={stagger}
              className="max-w-[36rem]"
            >
              <motion.p
                variants={fadeUp}
                className="flex items-center gap-4 text-accent"
              >
                <span className="label-mono">Depot air minum</span>
                <span
                  aria-hidden="true"
                  className="h-px w-14 bg-line-strong"
                />
              </motion.p>

              <motion.h1 variants={fadeUp} className="display-hero mt-6 text-ink">
                Air jernih,
                <br />
                harga jelas.
              </motion.h1>

              <motion.p variants={fadeUp} className="lede mt-6">
                Isi ulang galon dengan proses higienis, harga yang terpampang,
                dan pembayaran tunai maupun non-tunai.
              </motion.p>

              <motion.div
                variants={fadeUp}
                className="mt-8 flex flex-wrap items-center gap-3"
              >
                <Button asChild size="lg">
                  <Link to="/pesan">
                    Pesan sekarang
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link to="/layanan">Lihat layanan</Link>
                </Button>
              </motion.div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, ease: [0.22, 0.8, 0.2, 1], delay: 0.1 }}
              className="relative mx-auto w-full max-w-[470px] lg:mr-0 lg:ml-auto"
            >
              <div className="border border-line bg-white p-2">
                <div className="grid grid-cols-[1.35fr_1fr] gap-2">
                  <Photo
                    src="/photos/gallon-tall.jpg"
                    alt="Galon air minum 19 liter bermerek Tirta Mandiri"
                    width={245}
                    height={382}
                    eager
                    className="row-span-2 h-full"
                    imgClassName="object-cover"
                  />
                  <Photo
                    src="/photos/bottles.jpg"
                    alt="Tiga galon air minum siap diisi ulang"
                    width={170}
                    height={100}
                    eager
                    className="aspect-square"
                  />
                  <Photo
                    src="/photos/water-glass.jpg"
                    alt="Segelas air minum bening"
                    width={185}
                    height={270}
                    eager
                    className="aspect-square"
                    imgClassName="object-cover object-center"
                  />
                </div>
              </div>
              <span
                aria-hidden="true"
                className="absolute -top-px left-2 h-10 w-px bg-accent"
              />
            </motion.div>
          </div>
        </div>
      </section>

      {/* 2. Ringkasan depot */}
      <section aria-label="Ringkasan depot" className="border-b border-line">
        <div className="site-container">
          <dl className="grid grid-cols-2 gap-px bg-line sm:grid-cols-4">
            {summaryRows.map((row) => (
              <div key={row.label} className="bg-paper px-5 py-6 sm:px-6">
                <dt className="label-mono text-[9px] text-muted">{row.label}</dt>
                <dd className="mt-2.5 text-[14.5px] leading-6 font-medium text-ink">
                  {row.value}
                </dd>
                <p className="mt-1 text-[11.5px] text-muted">{row.hint}</p>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* 3. Standar layanan */}
      <section className="border-b border-line">
        <div className="site-container py-16 sm:py-20">
          <Reveal>
            <SectionHead
              label="Standar layanan"
              title="Empat hal yang kami jaga setiap hari."
              description="Bukan janji besar. Ini yang bisa Anda pastikan setiap kali datang ke depot."
            />
          </Reveal>

          <motion.ul
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.15 }}
            variants={stagger}
            className="mt-12 grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-4"
          >
            {principles.map(({ icon: Icon, title, detail }) => (
              <motion.li
                key={title}
                variants={fadeUp}
                className="bg-paper p-6 transition-colors hover:bg-white"
              >
                <Icon
                  className="size-5 text-accent"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <h3 className="mt-7 font-display text-[17px] leading-snug text-ink">
                  {title}
                </h3>
                <p className="mt-2 text-[13px] leading-6 text-muted">{detail}</p>
              </motion.li>
            ))}
          </motion.ul>
        </div>
      </section>

      {/* 4. Layanan dan harga */}
      <section id="layanan" className="border-b border-line bg-white">
        <div className="site-container py-16 sm:py-20">
          <Reveal>
            <SectionHead
              label="Layanan"
              title="Harga yang bisa Anda cek sebelum berangkat."
              description="Semua harga di bawah dipublikasikan oleh depot. Harga dapat berubah, jadi konfirmasi selalu disarankan."
            />
          </Reveal>

          <Reveal className="mt-10">
            <AsyncBoundary
              loading={products.loading}
              error={products.error}
              onRetry={products.reload}
              isEmpty={services.length === 0}
              loadingRows={3}
              emptyState={
                <div className="border-y border-line py-10">
                  <p className="font-display text-[17px] text-ink">
                    Harga belum dipublikasikan
                  </p>
                  <p className="mt-2 max-w-[46ch] text-[13.5px] leading-6 text-muted">
                    Pemilik depot belum mencantumkan harga layanan di halaman
                    ini. Hubungi depot untuk menanyakan harga terbaru.
                  </p>
                  <Button asChild variant="outline" size="sm" className="mt-5">
                    <Link to="/tentang-kami">
                      Hubungi depot
                      <ArrowUpRight aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
              }
            >
              <PriceLedger services={services} />
              <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="max-w-[62ch] text-[12px] leading-6 text-muted">
                  Harga per unit. Ketersediaan galon dan layanan antar dapat
                  berbeda, silakan tanyakan ke petugas.
                </p>
                <ArrowLink to="/layanan" className="shrink-0">
                  Semua layanan
                </ArrowLink>
              </div>
            </AsyncBoundary>
          </Reveal>
        </div>
      </section>

      {/* 5. Alur isi ulang */}
      <section id="alur" className="border-b border-line">
        <div className="site-container py-16 sm:py-20">
          <Reveal>
            <SectionHead
              title="Empat langkah, selesai di depot."
              description="Tidak perlu memesan lebih dulu. Datang, serahkan galon, lalu bawa pulang."
            />
          </Reveal>

          <motion.ol
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.2 }}
            variants={stagger}
            className="relative mt-11 grid gap-9 md:grid-cols-4 md:gap-6"
          >
            <span
              aria-hidden="true"
              className="absolute top-[13px] right-0 left-0 hidden h-px bg-line-strong md:block"
            />
            {refillSteps.map((step, index) => (
              <motion.li
                key={step.title}
                variants={fadeUp}
                className="relative pl-11 md:pl-0"
              >
                {index < refillSteps.length - 1 ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-7 -bottom-9 left-[13px] w-px bg-line-strong md:hidden"
                  />
                ) : null}
                <span className="absolute top-0 left-0 z-10 grid size-7 place-items-center border border-line-strong bg-paper font-mono text-[10px] tracking-wide text-accent md:static">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <h3 className="font-display text-[16px] text-ink md:mt-5">
                  {step.title}
                </h3>
                <p className="mt-1.5 max-w-[30ch] text-[13px] leading-6 text-muted">
                  {step.detail}
                </p>
              </motion.li>
            ))}
          </motion.ol>
        </div>
      </section>

      {/* 6. Lokasi dan jam buka */}
      <section id="lokasi" className="border-b border-line bg-white">
        <div className="site-container grid gap-10 py-16 sm:py-20 lg:grid-cols-[1fr_1.05fr] lg:items-start lg:gap-16">
          <Reveal>
            <SectionHead
              title="Mampir langsung ke depot."
              description="Jika alamat atau jam buka belum lengkap di sini, telepon depot lebih dulu sebelum berangkat."
            />

            {hasContact ? (
              <>
                <dl className="mt-10 border-t border-line">
                  <InfoRow label="Alamat" value={depot?.address} />
                  <InfoRow
                    label={`Jam ${todayName}`}
                    value={todayHours}
                    empty="Belum diisi"
                  />
                  <InfoRow
                    label="Telepon"
                    value={depot?.phone}
                    href={depot?.phone ? `tel:${depot.phone}` : null}
                    empty="Belum diisi"
                  />
                </dl>

                {hasAddress ? (
                  <div className="mt-8">
                    <Button asChild size="lg" variant="outline">
                      <a href={mapDirectionsUrl} target="_blank" rel="noreferrer">
                        Petunjuk arah
                        <ArrowUpRight aria-hidden="true" />
                      </a>
                    </Button>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="mt-10 border border-line bg-paper p-6">
                <p className="label-mono text-accent">Kontak depot</p>
                <p className="mt-3 font-display text-[17px] text-ink">
                  Kontak belum dilengkapi
                </p>
                <p className="mt-2 max-w-[46ch] text-[13px] leading-6 text-muted">
                  Pemilik depot belum mengisi alamat, jam buka, atau nomor
                  telepon. Tanyakan lokasi lewat halaman kontak atau asisten.
                </p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <Button asChild size="sm">
                    <Link to="/tentang-kami">
                      Hubungi depot
                      <ArrowUpRight aria-hidden="true" />
                    </Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link to="/chatbot">Tanya asisten</Link>
                  </Button>
                </div>
              </div>
            )}
          </Reveal>

          <Reveal delay={0.05}>
            {hasAddress ? (
              <div className="border border-line bg-paper p-2">
                <iframe
                  title={`Peta lokasi ${depot?.name || 'Depot Air Minum Tirta Mandiri'}`}
                  src={mapEmbedUrl}
                  className="aspect-[4/3] w-full border-0 grayscale-[35%]"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  allowFullScreen
                />
              </div>
            ) : (
              <div className="flex aspect-[4/3] flex-col items-center justify-center gap-4 border border-dashed border-line-strong bg-paper px-6 text-center">
                <span className="grid size-10 place-items-center border border-line bg-white text-muted">
                  <MapPin className="size-4" strokeWidth={1.6} aria-hidden="true" />
                </span>
                <p className="font-display text-[15px] text-ink">
                  Peta belum tersedia
                </p>
                <p className="max-w-[36ch] text-[12.5px] leading-6 text-muted">
                  Peta muncul otomatis setelah pemilik depot mengisi alamat
                  lengkap pada Informasi Depot.
                </p>
              </div>
            )}
          </Reveal>
        </div>
      </section>

      {/* 7. Pertanyaan umum */}
      <section id="pertanyaan" className="border-b border-line">
        <div className="site-container grid gap-10 py-16 sm:py-20 lg:grid-cols-[.72fr_1.28fr] lg:gap-16">
          <Reveal>
            <SectionHead
              title="Pertanyaan yang sering muncul."
              description="Tiga hal yang paling sering ditanyakan sebelum orang datang ke depot."
            />
            <ArrowLink to="/faq" className="mt-8">
              Semua pertanyaan
            </ArrowLink>
          </Reveal>

          <Reveal delay={0.05} className="border-t border-line">
            <AsyncBoundary
              loading={faqs.loading}
              error={faqs.error}
              onRetry={faqs.reload}
              isEmpty={questions.length === 0}
              loadingRows={3}
              emptyState={
                <div className="py-8">
                  <p className="text-[13.5px] leading-6 text-muted">
                    Pertanyaan umum belum dipublikasikan pemilik depot.
                  </p>
                  <ArrowLink to="/tentang-kami" className="mt-4">
                    Hubungi depot
                  </ArrowLink>
                </div>
              }
            >
              {questions.map((item) => (
                <FaqItem key={item.id} item={item} />
              ))}
            </AsyncBoundary>
          </Reveal>
        </div>
      </section>

      {/* 8. Ajakan menghubungi depot */}
      <section className="bg-white">
        <div className="site-container py-16 sm:py-20">
          <Reveal className="border border-line bg-mist px-6 py-10 sm:px-10 sm:py-12 lg:flex lg:items-center lg:justify-between lg:gap-12">
            <div>
              <h2 className="display-section max-w-[18ch] text-ink">
                Ada yang ingin ditanyakan?
              </h2>
              <p className="mt-4 max-w-[48ch] text-[14px] leading-7 text-muted">
                Hubungi depot untuk harga terbaru, ketersediaan galon, atau
                kebutuhan jumlah besar. Petugas akan menjawab langsung.
              </p>
            </div>
            <div className="mt-7 shrink-0 lg:mt-0">
              <Button asChild size="lg">
                <Link to="/tentang-kami">
                  Hubungi depot
                  <ArrowUpRight aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  )
}
