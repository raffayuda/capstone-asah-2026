import { motion } from 'framer-motion'
import { ArrowUpRight, CalendarClock } from 'lucide-react'
import { Link } from 'react-router-dom'

import {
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
import { fadeUp } from '@/lib/motion'
import { cn } from '@/lib/utils'

function waHref(value) {
  if (!value) return null
  const digits = String(value).replace(/\D/g, '')
  if (!digits) return null
  const normalized = digits.startsWith('0') ? `62${digits.slice(1)}` : digits
  return `https://wa.me/${normalized}`
}

export function Tentang() {
  const profile = useApiResource(({ signal }) =>
    api.get(endpoints.publicProfile, { signal }),
  )

  const depot = profile.data?.data ?? null
  const openingHours = depot?.openingHours || {}
  const hasOpeningHours = Object.values(openingHours).some(Boolean)
  const todayName = OPENING_HOURS_DAYS[(new Date().getDay() + 6) % 7]

  const contactHref = waHref(depot?.whatsapp) || (depot?.phone ? `tel:${depot.phone}` : null)
  const hasContact = Boolean(
    depot?.address || depot?.phone || depot?.whatsapp || depot?.email || depot?.instagram,
  )

  return (
    <div>
      <section className="border-b border-line">
        <div className="site-container grid gap-10 pt-12 pb-12 sm:pt-16 sm:pb-14 lg:grid-cols-[1.1fr_.9fr] lg:items-center lg:gap-16">
          <motion.div
            initial="hidden"
            animate="visible"
            variants={{
              hidden: {},
              visible: { transition: { staggerChildren: 0.08 } },
            }}
            className="max-w-[38rem]"
          >
            <motion.p variants={fadeUp} className="label-mono text-accent">
              Tentang depot
            </motion.p>
            <motion.h1
              variants={fadeUp}
              className="display-page mt-5 text-ink"
            >
              {depot?.name || 'Depot Air Minum Tirta Mandiri'}
            </motion.h1>
            <motion.p variants={fadeUp} className="lede mt-6">
              {depot?.description ||
                'Depot air minum isi ulang untuk kebutuhan rumah tangga dan usaha kecil. Informasi kontak dan jam buka yang tersedia ditampilkan di bawah.'}
            </motion.p>
            <motion.div variants={fadeUp} className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg">
                {contactHref ? (
                  <a href={contactHref} target="_blank" rel="noreferrer">
                    Hubungi depot
                    <ArrowUpRight aria-hidden="true" />
                  </a>
                ) : (
                  <Link to="/chatbot">
                    Tanya asisten
                    <ArrowUpRight aria-hidden="true" />
                  </Link>
                )}
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link to="/layanan">Lihat layanan</Link>
              </Button>
            </motion.div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.22, 0.8, 0.2, 1], delay: 0.08 }}
            className="border border-line bg-white p-2"
          >
            <Photo
              src="/photos/depot-wide.jpg"
              alt="Galon air minum dan unit penyaring di dalam depot"
              width={450}
              height={272}
              eager
              className="aspect-[450/272]"
            />
          </motion.div>
        </div>
      </section>

      <section className="border-b border-line bg-white">
        <div className="site-container py-14 sm:py-16">
          <AsyncBoundary
            loading={profile.loading}
            error={profile.error}
            onRetry={profile.reload}
            loadingRows={4}
          >
            <div className="grid gap-12 lg:grid-cols-[1.05fr_.95fr] lg:gap-16">
              <Reveal>
                <SectionHead
                  title="Kontak dan alamat."
                  description="Alamat, nomor telepon, dan kanal lain untuk menghubungi depot."
                  headingClassName="text-[24px] leading-tight sm:text-[26px]"
                />
                {hasContact ? (
                  <dl className="mt-8 border-t border-line">
                    <InfoRow label="Alamat" value={depot?.address} />
                    <InfoRow
                      label="Telepon"
                      value={depot?.phone}
                      href={depot?.phone ? `tel:${depot.phone}` : null}
                    />
                    <InfoRow
                      label="WhatsApp"
                      value={depot?.whatsapp}
                      href={waHref(depot?.whatsapp)}
                    />
                    <InfoRow
                      label="Email"
                      value={depot?.email}
                      href={depot?.email ? `mailto:${depot.email}` : null}
                    />
                    <InfoRow
                      label="Instagram"
                      value={depot?.instagram}
                      href={
                        depot?.instagram
                          ? `https://instagram.com/${String(depot.instagram).replace(/^@/, '')}`
                          : null
                      }
                    />
                  </dl>
                ) : (
                  <div className="mt-8 border border-line bg-paper p-6">
                    <p className="label-mono text-accent">Kontak depot</p>
                    <p className="mt-3 font-display text-[17px] text-ink">
                      Kontak belum dilengkapi
                    </p>
                    <p className="mt-2 max-w-[44ch] text-[13px] leading-6 text-muted">
                      Pemilik depot belum mengisi alamat, telepon, atau media
                      sosial. Gunakan asisten untuk menanyakan informasi yang
                      tersedia, atau periksa kembali halaman ini nanti.
                    </p>
                    <Button asChild size="sm" variant="outline" className="mt-5">
                      <Link to="/chatbot">
                        Tanya asisten
                        <ArrowUpRight aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                )}
              </Reveal>

              <Reveal delay={0.05}>
                <SectionHead
                  title="Jam operasional."
                  headingClassName="text-[24px] leading-tight sm:text-[26px]"
                  description={
                    hasOpeningHours
                      ? `Hari ini ${todayName.toLowerCase()}, jam buka tercantum di bawah.`
                      : 'Belum ada jam buka yang dipublikasikan.'
                  }
                />

                {hasOpeningHours ? (
                  <div className="mt-8 border border-line">
                    <div className="grid grid-cols-[1fr_120px] gap-4 border-b border-line bg-mist px-4 py-2.5">
                      <span className="label-mono text-[9px] text-muted">Hari</span>
                      <span className="label-mono text-right text-[9px] text-muted">
                        Jam
                      </span>
                    </div>
                    <ul>
                      {OPENING_HOURS_DAYS.map((day) => {
                        const isToday = day === todayName
                        const hours = openingHours?.[day]

                        return (
                          <li
                            key={day}
                            className={cn(
                              'grid grid-cols-[1fr_120px] gap-4 border-b border-line/70 px-4 py-3 text-[13.5px] last:border-b-0',
                              isToday && 'bg-accent-soft/50',
                            )}
                          >
                            <span
                              className={cn(
                                'flex items-center gap-2',
                                isToday ? 'font-medium text-ink' : 'text-muted',
                              )}
                            >
                              {day}
                              {isToday ? (
                                <span className="label-mono text-[8px] text-accent">
                                  Hari ini
                                </span>
                              ) : null}
                            </span>
                            <span
                              className={cn(
                                'text-right font-mono text-[12.5px] tabular-nums',
                                hours ? 'text-ink' : 'text-muted',
                              )}
                            >
                              {hours || 'Tutup'}
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                ) : (
                  <div className="mt-8 border border-line bg-paper px-5 py-8">
                    <CalendarClock
                      className="size-5 text-accent"
                      strokeWidth={1.6}
                      aria-hidden="true"
                    />
                    <p className="mt-4 font-display text-[16px] text-ink">
                      Jam buka belum diisi
                    </p>
                    <p className="mt-2 max-w-[46ch] text-[13px] leading-6 text-muted">
                      Pemilik depot belum mencantumkan jam operasional. Telepon
                      depot lebih dulu agar tidak menunggu di luar jam buka.
                    </p>
                  </div>
                )}
              </Reveal>
            </div>
          </AsyncBoundary>
        </div>
      </section>

      <section>
        <div className="site-container flex flex-col gap-6 py-12 sm:flex-row sm:items-center sm:justify-between sm:py-14">
          <div>
            <h2 className="font-display text-[22px] tracking-tight text-ink">
              Sudah tahu layanannya?
            </h2>
            <p className="mt-2 max-w-[52ch] text-[13.5px] leading-6 text-muted">
              Daftar harga yang dipublikasikan depot bisa dilihat lebih dulu
              sebelum Anda datang.
            </p>
          </div>
          <Button asChild variant="outline" size="lg" className="shrink-0 self-start sm:self-auto">
            <Link to="/layanan">
              Lihat layanan
              <ArrowUpRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </section>
    </div>
  )
}
