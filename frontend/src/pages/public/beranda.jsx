import {
  ArrowRight,
  CircleDollarSign,
  Clock3,
  Droplet,
  Handshake,
  HelpCircle,
  MapPin,
  MessageCircle,
  Phone,
  Sparkles,
} from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncBoundary } from '@/components/state-blocks'
import { Button } from '@/components/ui/button'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints } from '@/lib/api'
import { formatRupiah } from '@/lib/format'

const everydayServices = [
  { icon: Droplet, title: 'Isi ulang air', detail: 'Bawa galon Anda, kami bantu isi ulang.' },
  { icon: Sparkles, title: 'Galon bersih', detail: 'Galon dibersihkan sebelum pengisian.' },
  { icon: CircleDollarSign, title: 'Harga jelas', detail: 'Lihat harga layanan atau tanyakan langsung ke depot.' },
  { icon: Handshake, title: 'Pelayanan ramah', detail: 'Petugas siap membantu kebutuhan isi ulang Anda.' },
]

const refillSteps = [
  { title: 'Bawa galon', detail: 'Datang ke depot dengan galon yang ingin diisi.' },
  { title: 'Pilih layanan', detail: 'Petugas memberi tahu pilihan layanan dan harganya.' },
  { title: 'Isi ulang', detail: 'Petugas membantu membersihkan galon sebelum pengisian.' },
  { title: 'Selesaikan pembayaran', detail: 'Bayar di depot, lalu galon siap dibawa pulang.' },
]

const commonQuestions = [
  { question: 'Apa saja yang perlu dibawa untuk isi ulang?', answer: 'Bawa galon yang ingin diisi. Untuk memastikan jenis layanan dan ketentuan lainnya, silakan tanyakan langsung ke depot.' },
  { question: 'Di mana saya bisa melihat harga layanan?', answer: 'Harga yang tersedia ditampilkan di bagian layanan. Anda juga dapat menghubungi depot untuk memastikan harga terbaru.' },
  { question: 'Apakah tersedia layanan antar?', answer: 'Ketersediaan layanan antar dapat berbeda sesuai area dan waktu. Hubungi depot untuk menanyakan jangkauan serta jadwalnya.' },
]

const reveal = {
  hidden: { opacity: 0, y: 26 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 0.8, 0.2, 1] } },
}

const stagger = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.1 } },
}

function FaqItem({ item }) {
  const [open, setOpen] = useState(false)

  return (
    <motion.article variants={reveal} className="border-b border-[#dce9ea]">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-4 py-5 text-left text-base font-medium text-[#0f2942] transition-colors hover:text-brand-700"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="flex items-center gap-3"><HelpCircle className="size-4 shrink-0 text-brand-600" />{item.question}</span>
        <motion.span animate={{ rotate: open ? 45 : 0 }} transition={{ duration: 0.22 }} className="text-xl text-brand-600">+</motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && <motion.div key="answer" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease: 'easeInOut' }} className="overflow-hidden"><p className="max-w-2xl pb-5 pl-7 text-sm leading-7 text-[#627b8a]">{item.answer}</p></motion.div>}
      </AnimatePresence>
    </motion.article>
  )
}

function ServiceCard({ service }) {
  return (
    <motion.article variants={reveal} whileHover={{ y: -7, scale: 1.015 }} whileTap={{ scale: 0.99 }} transition={{ type: 'spring', stiffness: 300, damping: 24 }} className="group flex flex-col overflow-hidden rounded-xl border border-[#dce9ea] bg-white p-4 shadow-[0_10px_30px_rgba(15,41,66,.05)] transition-colors hover:border-brand-400 hover:shadow-[0_18px_36px_rgba(15,41,66,.11)]">
      <div className="service-photo service-photo--refill mb-5 aspect-[5/3] rounded-lg" role="img" aria-label="Galon air minum" />
      <p className="text-xs font-medium tracking-wide text-brand-600">LAYANAN DEPOT</p>
      <h3 className="mt-2 text-xl font-medium text-[#0f2942]">{service.name}</h3>
      {service.description && <p className="mt-2 text-sm leading-6 text-[#627b8a]">{service.description}</p>}
      <p className="mt-4 text-sm text-[#627b8a]">Mulai <span className="font-semibold text-[#0f2942]">{formatRupiah(service.price)}</span></p>
    </motion.article>
  )
}

export function Beranda() {
  const products = useApiResource(({ signal }) => api.get(endpoints.publicProducts, { signal }))
  const profile = useApiResource(({ signal }) => api.get(endpoints.publicProfile, { signal }))
  const services = products.data?.data ?? []
  const depot = profile.data?.data ?? null
  const mapQuery = depot?.address || depot?.name || 'Depot Air Minum Tirta Mandiri'
  const mapEmbedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&output=embed`
  const mapDirectionsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`

  return (
    <>
      <motion.section initial="hidden" animate="visible" variants={stagger} className="relative isolate overflow-hidden border-b border-[#dce9ea] bg-gradient-to-br from-[#f4fbfc] via-[#fafdfd] to-[#e8f4f5] py-12 sm:py-16 lg:py-20">
        <div className="pointer-events-none absolute -right-24 -top-28 -z-10 size-[28rem] rounded-full bg-[#d7edf0]/70 blur-3xl" />
        <div className="site-container grid items-center gap-10 lg:grid-cols-[1.05fr_.95fr] lg:gap-16">
        <motion.div variants={reveal} className="space-y-6">
          <span className="inline-flex items-center gap-2 rounded-full bg-brand-100 px-3.5 py-2 text-[11px] font-semibold tracking-wide text-brand-800">
            <span className="size-1.5 rounded-full bg-brand-600" /> DEPOT AIR MINUM · {depot?.name || 'TIRTA MANDIRI'}
          </span>
          <h1 className="max-w-2xl text-5xl leading-[1.08] tracking-[-.035em] text-[#0f2942] sm:text-6xl">
            Air minum untuk <em className="font-normal text-brand-700">kebutuhan sehari-hari.</em>
          </h1>
          <p className="max-w-lg text-base leading-7 text-[#627b8a]">
            {depot?.tagline || 'Isi ulang air galon dengan pelayanan yang ramah dan harga yang jelas. Mampir ke depot atau hubungi kami untuk informasi layanan.'}
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}>
            <Button asChild size="lg" className="rounded-full bg-[#0f2942] px-6 hover:bg-[#1c5063]">
              <Link to="/layanan">Lihat layanan <ArrowRight aria-hidden="true" /></Link>
            </Button>
            </motion.div>
            <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}>
            <Button asChild size="lg" variant="outline" className="rounded-full border-[#cbdcde] px-6 text-[#0f2942] hover:bg-brand-50">
              <Link to="/tentang-kami"><MessageCircle aria-hidden="true" /> Hubungi depot</Link>
            </Button>
            </motion.div>
          </div>
          <div className="grid max-w-lg grid-cols-2 gap-5 border-t border-[#dce9ea] pt-5 text-sm">
            <div className="flex items-start gap-3"><Clock3 className="mt-0.5 size-4 text-brand-600" /><span><strong className="block font-semibold text-[#0f2942]">Jam operasional</strong><span className="mt-1 block text-xs text-[#627b8a]">Lihat jadwal depot</span></span></div>
            <div className="flex items-start gap-3"><MapPin className="mt-0.5 size-4 text-brand-600" /><span><strong className="block font-semibold text-[#0f2942]">Lokasi depot</strong><span className="mt-1 block text-xs text-[#627b8a]">{depot?.address || 'Alamat tersedia di halaman kontak'}</span></span></div>
          </div>
        </motion.div>
        <motion.div variants={reveal} className="relative mx-auto w-full max-w-[470px] lg:ml-auto">
          <div className="rounded-[46%_46%_12px_12px] border border-white bg-white p-3 shadow-[0_28px_70px_rgba(15,41,66,.12)]">
            <div className="hero-photo aspect-[4/4.3] rounded-[46%_46%_8px_8px]" role="img" aria-label="Suasana depot isi ulang air minum" />
          </div>
          <div className="absolute -bottom-4 left-4 right-4 rounded-lg border border-[#dce9ea] bg-white/95 p-4 shadow-sm sm:left-8 sm:right-8">
            <div className="flex items-center gap-3"><span className="flex size-9 items-center justify-center rounded-full bg-brand-100 text-brand-700"><Droplet className="size-5" /></span><div><p className="text-sm font-semibold text-[#0f2942]">Mudah untuk kebutuhan rumah</p><p className="mt-0.5 text-xs text-[#627b8a]">Isi ulang galon, praktis setiap hari.</p></div></div>
          </div>
        </motion.div>
        </div>
      </motion.section>

      <motion.section id="filosofi" initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.18 }} variants={reveal} className="site-container border-b border-[#dce9ea] py-12 sm:py-16">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="editorial-label">LAYANAN HARIAN</p><h2 className="mt-2 text-3xl tracking-tight sm:text-4xl">Hal sederhana yang kami jaga.</h2></div><p className="max-w-md text-sm leading-6 text-[#627b8a]">Layanan isi ulang untuk kebutuhan sehari-hari, dengan informasi yang bisa ditanyakan langsung kepada petugas.</p></div>
        <motion.div variants={stagger} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{everydayServices.map(({ icon: Icon, title, detail }, index) => <motion.article key={title} variants={reveal} whileHover={{ y: -5 }} className="rounded-xl border border-[#dce9ea] bg-white p-5 shadow-[0_8px_22px_rgba(15,41,66,.04)]"><span className="font-editorial text-sm text-brand-600">0{index + 1} / DEPOT</span><Icon className="mt-4 size-5 text-brand-600" aria-hidden="true" /><h3 className="mt-3 text-xl font-medium">{title}</h3><p className="mt-1 text-sm leading-6 text-[#627b8a]">{detail}</p></motion.article>)}</motion.div>
      </motion.section>

      <motion.section initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.15 }} variants={reveal} className="site-container py-12 sm:py-16">
        <div className="relative overflow-hidden rounded-2xl bg-[#0f2942] px-6 py-8 text-white sm:px-10 sm:py-10 lg:grid lg:grid-cols-[1fr_1fr] lg:items-center lg:gap-12">
          <div className="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-[#286679]/60 blur-3xl" />
          <div className="relative"><p className="text-xs font-semibold tracking-[.16em] text-[#a8cbd1]">INFORMASI DEPOT</p><h2 className="mt-3 max-w-lg text-3xl leading-tight sm:text-4xl">Lebih nyaman kalau informasinya jelas.</h2><p className="mt-3 max-w-lg text-sm leading-6 text-white/70">Harga, pilihan isi ulang, dan jam buka bisa berbeda. Tanyakan langsung kepada petugas sebelum berkunjung.</p></div>
          <div className="relative mt-7 grid gap-3 sm:grid-cols-3 lg:mt-0">{[{ icon: CircleDollarSign, label: 'Harga layanan' }, { icon: Droplet, label: 'Pilihan isi ulang' }, { icon: Clock3, label: 'Jam operasional' }].map(({ icon: Icon, label }) => <div key={label} className="rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm"><Icon className="size-5 text-[#a8cbd1]" /><p className="mt-3 text-sm font-medium">{label}</p><p className="mt-1 text-xs text-white/60">Tanyakan ke depot</p></div>)}</div>
        </div>
      </motion.section>

      <motion.section id="layanan" initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.12 }} variants={reveal} className="bg-[#f4f9fa] py-14 sm:py-20">
        <div className="site-container">
          <div className="mb-9 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div><p className="editorial-label">LAYANAN KAMI</p><h2 className="mt-2 text-3xl tracking-tight sm:text-4xl">Isi ulang dan kebutuhan galon</h2></div>
            <p className="max-w-md text-sm leading-6 text-[#627b8a]">Informasi layanan dan harga yang tersedia di depot. Silakan hubungi kami untuk memastikan harga terbaru.</p>
          </div>
          <AsyncBoundary loading={products.loading} error={products.error} onRetry={products.reload} isEmpty={services.length === 0} loadingRows={3} emptyState={<div className="border-t border-dashed border-[#cbdcde] py-8 text-sm text-[#627b8a]">Informasi layanan belum tersedia. Silakan hubungi depot untuk menanyakan harga isi ulang.</div>}>
            <motion.div variants={stagger} className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{services.slice(0, 3).map((service) => <ServiceCard key={service.id} service={service} />)}</motion.div>
          </AsyncBoundary>
          <motion.div whileHover={{ x: 4 }} whileTap={{ scale: 0.98 }} className="mt-8 inline-flex"><Link to="/layanan" className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700 hover:text-brand-900">Semua layanan <ArrowRight className="size-4" /></Link></motion.div>
        </div>
      </motion.section>

      <motion.section id="alur" initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.16 }} variants={reveal} className="site-container grid gap-10 py-14 sm:py-20 lg:grid-cols-[.8fr_1.2fr]">
        <div className="max-w-md"><p className="editorial-label">CARA ISI ULANG</p><h2 className="mt-3 text-3xl leading-tight sm:text-4xl">Mudah, langsung di depot.</h2><p className="mt-4 text-sm leading-7 text-[#627b8a]">Proses isi ulang sehari-hari yang sederhana. Jika ada hal yang ingin dipastikan, petugas kami siap membantu.</p><div className="mt-7 hero-photo min-h-[170px] rounded-xl" role="img" aria-label="Galon air minum siap diisi ulang" /></div>
        <motion.ol variants={stagger} className="grid gap-3 sm:grid-cols-2">
          {refillSteps.map((step, index) => <motion.li key={step.title} variants={reveal} whileHover={{ y: -4 }} className="rounded-xl border border-[#dce9ea] bg-white p-5 shadow-[0_8px_22px_rgba(15,41,66,.04)]"><span className="inline-flex size-9 items-center justify-center rounded-full bg-brand-100 font-editorial text-sm text-brand-800">0{index + 1}</span><h3 className="mt-4 text-xl font-medium">{step.title}</h3><p className="mt-1 text-sm leading-6 text-[#627b8a]">{step.detail}</p></motion.li>)}
        </motion.ol>
      </motion.section>

      <motion.section id="kebutuhan" initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.12 }} variants={reveal} className="relative overflow-hidden bg-[#eaf4f5] py-14 sm:py-20">
        <div className="site-container grid gap-8 lg:grid-cols-[.85fr_1.15fr] lg:items-center">
          <div><p className="editorial-label">UNTUK HARIAN</p><h2 className="mt-3 text-3xl leading-tight sm:text-4xl">Isi ulang sesuai kebutuhan rumah.</h2><p className="mt-4 max-w-md text-sm leading-7 text-[#627b8a]">Datang langsung untuk isi ulang galon. Jika membutuhkan layanan antar atau jumlah tertentu, tanyakan ketersediaannya kepada depot.</p><motion.div whileHover={{ y: -3 }} whileTap={{ scale: 0.98 }} className="mt-6 inline-flex"><Link to="/layanan" className="inline-flex items-center gap-2 rounded-full bg-[#0f2942] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-800">Lihat daftar layanan <ArrowRight className="size-4" /></Link></motion.div></div>
          <div className="grid gap-4 sm:grid-cols-2"><motion.div whileHover={{ y: -5 }} className="service-photo service-photo--refill min-h-[230px] rounded-2xl border-4 border-white shadow-lg" role="img" aria-label="Galon air isi ulang" /><div className="flex flex-col justify-center rounded-2xl bg-white p-6 shadow-sm sm:p-8"><span className="font-editorial text-5xl text-brand-600">19L</span><p className="mt-3 text-lg font-medium text-[#0f2942]">Ukuran galon yang umum</p><p className="mt-2 text-sm leading-6 text-[#627b8a]">Tanyakan kepada petugas jika Anda memiliki jenis wadah atau kebutuhan yang berbeda.</p></div></div>
        </div>
      </motion.section>

      <motion.section id="lokasi" initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.12 }} variants={reveal} className="bg-[#f4f9fa] py-14 sm:py-20">
        <div className="site-container grid gap-8 lg:grid-cols-[.9fr_1.1fr] lg:items-center">
          <div className="flex flex-col justify-center rounded-xl bg-white p-6 sm:p-9">
            <p className="editorial-label">KUNJUNGI DEPOT</p>
            <h2 className="mt-3 text-3xl leading-tight sm:text-4xl">{depot?.name || 'Tirta Mandiri'}</h2>
            <div className="mt-6 space-y-5 text-sm">
              <div className="flex gap-3"><MapPin className="mt-0.5 size-4 shrink-0 text-brand-600" /><div><p className="font-semibold text-[#0f2942]">Alamat</p><p className="mt-1 leading-6 text-[#627b8a]">{depot?.address || 'Hubungi depot untuk informasi alamat.'}</p></div></div>
              <div className="flex gap-3"><Clock3 className="mt-0.5 size-4 shrink-0 text-brand-600" /><div><p className="font-semibold text-[#0f2942]">Jam operasional</p>{Object.entries(depot?.openingHours || {}).filter(([, hours]) => hours).length ? <ul className="mt-1 grid grid-cols-2 gap-x-5 gap-y-1 text-[#627b8a]">{Object.entries(depot.openingHours).filter(([, hours]) => hours).map(([day, hours]) => <li key={day}>{day}: {hours}</li>)}</ul> : <p className="mt-1 leading-6 text-[#627b8a]">Tanyakan jam buka melalui kontak depot.</p>}</div></div>
              {depot?.phone && <div className="flex gap-3"><Phone className="mt-0.5 size-4 shrink-0 text-brand-600" /><div><p className="font-semibold text-[#0f2942]">Telepon</p><a href={`tel:${depot.phone}`} className="mt-1 inline-block text-[#627b8a] hover:text-brand-700">{depot.phone}</a></div></div>}
            </div>
            <motion.a href={mapDirectionsUrl} target="_blank" rel="noreferrer" whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} className="mt-7 inline-flex w-fit items-center gap-2 rounded-full bg-[#0f2942] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-800">Buka petunjuk arah <ArrowRight className="size-4" /></motion.a>
          </div>
          <div className="overflow-hidden rounded-xl border border-[#dce9ea] bg-white p-2 shadow-sm">
            <iframe title={`Peta lokasi ${depot?.name || 'Depot Air Minum Tirta Mandiri'}`} src={mapEmbedUrl} className="h-[340px] w-full rounded-lg border-0 sm:h-[400px]" loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 text-xs text-[#627b8a]"><span>{depot?.address || 'Peta menampilkan hasil pencarian nama depot. Isi alamat lengkap di panel depot agar titik peta lebih akurat.'}</span><motion.a href={mapDirectionsUrl} target="_blank" rel="noreferrer" whileHover={{ x: 3 }} className="shrink-0 font-semibold text-brand-700 hover:text-brand-900">Buka di Google Maps</motion.a></div>
          </div>
        </div>
      </motion.section>

      <motion.section id="pertanyaan" initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.14 }} variants={reveal} className="site-container grid gap-8 py-14 sm:py-20 lg:grid-cols-[.75fr_1.25fr]">
        <div><p className="editorial-label">PERTANYAAN UMUM</p><h2 className="mt-3 text-3xl leading-tight sm:text-4xl">Yang sering ditanyakan.</h2><p className="mt-3 text-sm leading-6 text-[#627b8a]">Belum menemukan jawaban? Silakan hubungi depot.</p></div>
        <motion.div variants={stagger} className="divide-y divide-[#dce9ea] border-y border-[#dce9ea]">
          {commonQuestions.map((item) => <FaqItem key={item.question} item={item} />)}
        </motion.div>
      </motion.section>

      <motion.section initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.18 }} variants={reveal} className="site-container pb-14 sm:pb-20">
        <div className="flex flex-col gap-5 rounded-xl bg-[#0f2942] px-6 py-8 text-white sm:flex-row sm:items-center sm:justify-between sm:px-10 sm:py-9">
          <div><p className="text-xs font-semibold tracking-[.15em] text-[#a8cbd1]">ADA YANG INGIN DITANYAKAN?</p><h2 className="mt-2 text-2xl sm:text-3xl">Kami siap membantu.</h2><p className="mt-2 text-sm text-white/70">Hubungi depot untuk informasi harga, jam buka, atau layanan antar.</p></div>
          <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}><Button asChild size="lg" variant="secondary" className="shrink-0 rounded-full"><Link to="/tentang-kami"><Phone aria-hidden="true" /> Kontak depot</Link></Button></motion.div>
        </div>
      </motion.section>
    </>
  )
}
