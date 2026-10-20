import { motion } from 'framer-motion'
import { ArrowRight, ArrowUpRight, Info } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Photo, Reveal } from '@/components/public-ui'
import { AsyncBoundary } from '@/components/state-blocks'
import { Button } from '@/components/ui/button'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints } from '@/lib/api'
import { formatRupiah } from '@/lib/format'
import { fadeUp } from '@/lib/motion'

export function LayananPublik() {
  const products = useApiResource(({ signal }) =>
    api.get(endpoints.publicProducts, { signal }),
  )

  const services = products.data?.data ?? []

  return (
    <div>
      <section className="border-b border-line">
        <div className="site-container grid gap-10 pt-12 pb-12 sm:pt-16 sm:pb-14 lg:grid-cols-[1.05fr_.95fr] lg:items-end lg:gap-16">
          <motion.div
            initial="hidden"
            animate="visible"
            variants={{
              hidden: {},
              visible: { transition: { staggerChildren: 0.08 } },
            }}
            className="max-w-[36rem]"
          >
            <motion.p variants={fadeUp} className="label-mono text-accent">
              Layanan dan harga
            </motion.p>
            <motion.h1
              variants={fadeUp}
              className="display-page mt-5 text-ink"
            >
              Layanan dan harga di depot.
            </motion.h1>
            <motion.p variants={fadeUp} className="lede mt-6">
              Harga di bawah adalah harga yang dipublikasikan pemilik depot.
              Untuk jumlah besar atau kebutuhan khusus, konfirmasi dulu ke
              petugas.
            </motion.p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.22, 0.8, 0.2, 1], delay: 0.08 }}
            className="border border-line bg-white p-2"
          >
            <Photo
              src="/photos/depot-wide.jpg"
              alt="Galon air dan unit penyaring di dalam depot"
              width={450}
              height={272}
              eager
              className="aspect-[450/272]"
            />
          </motion.div>
        </div>
      </section>

      <section className="border-b border-line bg-white">
        <div className="site-container py-12 sm:py-16">
          <div className="mb-6 flex items-baseline justify-between gap-6">
            <p className="label-mono text-muted">Daftar layanan</p>
            <p className="label-mono text-muted">
              {services.length ? `${services.length} layanan` : 'Belum ada data'}
            </p>
          </div>

          <AsyncBoundary
            loading={products.loading}
            error={products.error}
            onRetry={products.reload}
            isEmpty={services.length === 0}
            loadingRows={4}
            emptyState={
              <div className="border-y border-line py-12">
                <p className="font-display text-[19px] text-ink">
                  Belum ada layanan yang dipublikasikan
                </p>
                <p className="mt-2 max-w-[52ch] text-[13.5px] leading-6 text-muted">
                  Pemilik depot belum mencantumkan layanan dan harga di halaman
                  publik. Hubungi depot untuk informasi terbaru.
                </p>
                <Button asChild variant="outline" size="sm" className="mt-6">
                  <Link to="/tentang-kami">
                    Hubungi depot
                    <ArrowUpRight aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            }
          >
            <motion.ul
              initial="hidden"
              animate="visible"
              variants={{
                hidden: {},
                visible: { transition: { staggerChildren: 0.06 } },
              }}
              className="border-b border-line sm:border-b-0"
            >
              {services.map((service) => (
                <motion.li
                  key={service.id}
                  variants={fadeUp}
                  className="grid grid-cols-1 gap-3 border-b border-line py-6 sm:grid-cols-[1fr_190px] sm:items-baseline sm:gap-8 sm:py-7"
                >
                  <div>
                    <h2 className="font-display text-[18px] tracking-tight text-ink">
                      {service.name}
                    </h2>
                    {service.description ? (
                      <p className="mt-1.5 max-w-[54ch] text-[13px] leading-6 text-muted">
                        {service.description}
                      </p>
                    ) : null}
                  </div>

                  <div className="sm:text-right">
                    <span className="label-mono block text-[9px] text-muted sm:hidden">
                      Harga
                    </span>
                    <span className="font-mono text-[17px] font-medium tracking-tight text-ink tabular-nums">
                      {formatRupiah(service.price)}
                    </span>
                    <Link
                      to={`/pesan?layanan=${service.id}`}
                      className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] font-semibold text-accent transition-colors hover:text-accent-dark"
                    >
                      Pesan
                      <ArrowRight className="size-3" aria-hidden="true" />
                    </Link>
                  </div>
                </motion.li>
              ))}
            </motion.ul>
          </AsyncBoundary>

          <div className="mt-8 flex items-start gap-3 border border-line bg-paper px-5 py-4">
            <Info
              className="mt-0.5 size-4 shrink-0 text-accent"
              strokeWidth={1.6}
              aria-hidden="true"
            />
            <p className="max-w-[70ch] text-[12.5px] leading-6 text-muted">
              Harga yang tampil adalah data terakhir yang dipublikasikan pemilik
              depot. Harga dapat berubah, dan ketersediaan layanan antar
              berbeda-beda sesuai area.
            </p>
          </div>
        </div>
      </section>

      <section>
        <div className="site-container flex flex-col gap-6 py-12 sm:flex-row sm:items-center sm:justify-between sm:py-14">
          <Reveal>
            <h2 className="font-display text-[22px] tracking-tight text-ink">
              Butuh jumlah besar?
            </h2>
            <p className="mt-2 max-w-[52ch] text-[13.5px] leading-6 text-muted">
              Tanyakan ketersediaan galon dan jadwal pengantaran ke depot
              sebelum menentukan jumlah.
            </p>
          </Reveal>
          <Button asChild size="lg" className="shrink-0 self-start sm:self-auto">
            <Link to="/tentang-kami">
              Hubungi depot
              <ArrowUpRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </section>
    </div>
  )
}
