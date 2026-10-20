import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import {
  ArrowUpRight,
  Droplets,
  Instagram,
  MapPin,
  Menu,
  Phone,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'

import { PublicChatWidget } from '@/components/public-chat-widget'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints } from '@/lib/api'
import { cn } from '@/lib/utils'

const navItems = [
  { to: '/', label: 'Beranda' },
  { to: '/layanan', label: 'Layanan' },
  { to: '/pesan', label: 'Pesan' },
  { to: '/tentang-kami', label: 'Tentang Kami' },
  { to: '/faq', label: 'FAQ' },
  { to: '/chatbot', label: 'Tanya Asisten' },
]

function BrandMark({ name, compact = false }) {
  return (
    <span className="flex items-center gap-3">
      <span
        className={cn(
          'grid shrink-0 place-items-center bg-ink text-white',
          compact ? 'size-8' : 'size-9',
        )}
      >
        <Droplets className="size-[18px]" strokeWidth={1.6} aria-hidden="true" />
      </span>
      <span className="min-w-0 leading-none">
        <span
          className={cn(
            'block truncate font-display font-medium tracking-[-0.02em] text-ink',
            compact ? 'text-[16px]' : 'text-[17px]',
          )}
        >
          {name}
        </span>
        <span className="label-mono mt-1.5 block text-[8.5px] text-muted">
          Depot air minum
        </span>
      </span>
    </span>
  )
}

export function PublicLayout() {
  const [open, setOpen] = useState(false)
  const location = useLocation()

  const { data: profileResponse } = useApiResource(({ signal }) =>
    api.get(endpoints.publicProfile, { signal }),
  )

  const profile = profileResponse?.data ?? null
  const depotName = profile?.name || 'Tirta Mandiri'
  const year = new Date().getFullYear()

  const contactRows = [
    {
      icon: MapPin,
      label: 'Alamat',
      value: profile?.address,
      href: profile?.address
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(profile.address)}`
        : null,
    },
    {
      icon: Phone,
      label: 'Telepon',
      value: profile?.phone,
      href: profile?.phone ? `tel:${profile.phone}` : null,
    },
    {
      icon: Instagram,
      label: 'Instagram',
      value: profile?.instagram,
      href: profile?.instagram
        ? `https://instagram.com/${String(profile.instagram).replace(/^@/, '')}`
        : null,
    },
  ].filter((row) => Boolean(row.value))

  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ duration: 0.28, ease: [0.22, 0.8, 0.2, 1] }}
    >
      <div className="public-shell flex min-h-svh flex-col bg-paper">
        <a
          href="#konten-utama"
          className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:text-white"
        >
          Lewati ke konten
        </a>

        <header className="sticky top-0 z-40 border-b border-line bg-paper/85 backdrop-blur-md">
          <div className="site-container flex h-[68px] items-center justify-between gap-6">
            <Link
              to="/"
              aria-label={`${depotName}, kembali ke beranda`}
              className="shrink-0 transition-opacity hover:opacity-80"
            >
              <BrandMark name={depotName} />
            </Link>

            <nav
              aria-label="Navigasi utama"
              className="hidden items-center gap-7 lg:flex"
            >
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    cn(
                      'relative py-1 text-[13px] font-medium transition-colors',
                      isActive ? 'text-ink' : 'text-muted hover:text-ink',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {item.label}
                      <span
                        aria-hidden="true"
                        className={cn(
                          'absolute inset-x-0 -bottom-1 h-px transition-colors',
                          isActive ? 'bg-accent' : 'bg-transparent',
                        )}
                      />
                    </>
                  )}
                </NavLink>
              ))}
            </nav>

            <div className="flex items-center gap-2">
              <Link
                to="/pesanan"
                className="hidden text-[12px] font-medium text-muted transition-colors hover:text-ink xl:inline-flex"
              >
                Lacak pesanan
              </Link>

              <Link
                to="/login"
                className="hidden h-9 items-center gap-1.5 border border-line-strong px-4 text-[12px] font-semibold tracking-[0.02em] text-ink transition-colors hover:border-ink hover:bg-mist sm:inline-flex"
              >
                Login
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </Link>

              <button
                type="button"
                onClick={() => setOpen((value) => !value)}
                className="grid size-9 place-items-center border border-line-strong text-ink transition-colors hover:bg-mist lg:hidden"
                aria-expanded={open}
                aria-controls="menu-publik"
                aria-label={open ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              >
                {open ? (
                  <X className="size-[18px]" aria-hidden="true" />
                ) : (
                  <Menu className="size-[18px]" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {open ? (
              <motion.nav
                id="menu-publik"
                aria-label="Navigasi seluler"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.24, ease: 'easeOut' }}
                className="overflow-hidden border-t border-line bg-paper lg:hidden"
              >
                <div className="site-container flex flex-col py-3">
                  {navItems.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/'}
                      onClick={() => setOpen(false)}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center justify-between border-b border-line/70 py-3 text-[15px]',
                          isActive ? 'text-ink' : 'text-muted',
                        )
                      }
                    >
                      {item.label}
                      <ArrowUpRight
                        className="size-4 text-line-strong"
                        aria-hidden="true"
                      />
                    </NavLink>
                  ))}
                  <Link
                    to="/pesanan"
                    onClick={() => setOpen(false)}
                    className="mt-2 flex items-center justify-between border-b border-line/70 py-3 text-[15px] text-muted"
                  >
                    Lacak pesanan
                    <ArrowUpRight className="size-4 text-line-strong" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/login"
                    onClick={() => setOpen(false)}
                    className="mt-4 inline-flex h-11 items-center justify-center bg-ink text-[13px] font-semibold text-white"
                  >
                    Login panel depot
                  </Link>
                </div>
              </motion.nav>
            ) : null}
          </AnimatePresence>
        </header>

        <AnimatePresence mode="wait" initial={false}>
          <motion.main
            id="konten-utama"
            key={location.pathname}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="flex-1"
          >
            <Outlet />
          </motion.main>
        </AnimatePresence>

        <footer className="border-t border-line bg-paper">
          <div className="site-container py-14">
            <div className="grid gap-10 md:grid-cols-12 md:gap-8">
              <div className="md:col-span-5">
                <BrandMark name={depotName} compact />
                <p className="mt-5 max-w-[36ch] text-[13.5px] leading-6 text-muted">
                  {profile?.description ||
                    'Informasi depot belum dilengkapi oleh pemilik. Hubungi depot untuk detail layanan dan ketersediaan.'}
                </p>
              </div>

              <nav aria-label="Navigasi footer" className="md:col-span-3">
                <p className="label-mono text-[9.5px] text-muted">Navigasi</p>
                <ul className="mt-4 space-y-2.5">
                  {navItems.map((item) => (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        className="text-[13.5px] text-ink-soft transition-colors hover:text-accent"
                      >
                        {item.label}
                      </Link>
                    </li>
                  ))}
                  <li>
                    <Link
                      to="/pesanan"
                      className="text-[13.5px] text-ink-soft transition-colors hover:text-accent"
                    >
                      Lacak pesanan
                    </Link>
                  </li>
                </ul>
              </nav>

              <div className="md:col-span-4">
                <p className="label-mono text-[9.5px] text-muted">Kontak</p>
                {contactRows.length ? (
                  <ul className="mt-4 space-y-3">
                    {contactRows.map(({ icon: Icon, label, value, href }) => (
                      <li key={label} className="flex items-start gap-2.5">
                        <Icon
                          className="mt-0.5 size-4 shrink-0 text-line-strong"
                          strokeWidth={1.6}
                          aria-hidden="true"
                        />
                        <span className="text-[13.5px] leading-6 text-ink-soft">
                          {href ? (
                            <a
                              href={href}
                              target="_blank"
                              rel="noreferrer"
                              className="transition-colors hover:text-accent"
                            >
                              {value}
                            </a>
                          ) : (
                            value
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-4 max-w-[30ch] text-[13px] leading-6 text-muted">
                    Kontak depot belum diisi pemilik.{' '}
                    <Link
                      to="/tentang-kami"
                      className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-accent"
                    >
                      Lihat halaman kontak
                    </Link>
                  </p>
                )}
              </div>
            </div>

            <div className="mt-12 border-t border-line pt-6">
              <p className="text-[12px] text-muted">
                © {year} Depot Air Minum {depotName}. Seluruh harga mengikuti
                ketentuan depot.
              </p>
            </div>
          </div>
        </footer>

        <PublicChatWidget />
      </div>
    </MotionConfig>
  )
}
