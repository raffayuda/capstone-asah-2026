import { Droplets, Instagram, LogIn, MapPin, Menu, Phone, X } from 'lucide-react'
import { useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'

import { api, endpoints } from '@/lib/api'
import { useApiResource } from '@/hooks/useApiResource'
import { PublicChatWidget } from '@/components/public-chat-widget'

const navItems = [
  { to: '/', label: 'Beranda' },
  { to: '/layanan', label: 'Layanan' },
  { to: '/tentang-kami', label: 'Tentang Kami' },
  { to: '/faq', label: 'FAQ' },
  { to: '/chatbot', label: 'Tanya Asisten' },
]

function navClass({ isActive }) {
  return [
    'text-[13px] font-medium transition-colors',
    isActive ? 'text-brand-700' : 'text-[#405b6c] hover:text-brand-600',
  ].join(' ')
}

export function PublicLayout() {
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const { data: profileResponse } = useApiResource(({ signal }) =>
    api.get(endpoints.publicProfile, { signal }),
  )
  const profile = profileResponse?.data ?? null

  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.24, ease: [0.22, 0.8, 0.2, 1] }}>
    <div className="public-shell flex min-h-svh flex-col bg-[#fafdfd]">
      <header className="sticky top-0 z-40 border-b border-[#dce9ea] bg-[#fafdfd]/95 backdrop-blur">
        <div className="site-container flex h-[76px] items-center justify-between gap-4">
          <motion.div whileHover={{ scale: 1.025 }} whileTap={{ scale: 0.97 }}>
          <Link to="/" className="flex items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-full bg-[#0f2942] text-white">
              <Droplets className="size-5" aria-hidden="true" />
            </span>
            <span className="leading-tight">
              <span className="block font-editorial text-xl font-medium tracking-tight text-[#0f2942]">
                {profile?.name || 'Tirta Mandiri'}
              </span>
              <span className="mt-1 block text-[9px] font-semibold tracking-[.14em] text-[#627b8a] uppercase">Depot Air Minum</span>
            </span>
          </Link>
          </motion.div>

          <nav className="hidden items-center gap-8 md:flex">
            {navItems.map((item) => (
              <motion.div key={item.to} whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }}>
              <NavLink key={item.to} to={item.to} className={navClass} end={item.to === '/'}>
                {item.label}
              </NavLink>
              </motion.div>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Link to="/login" className="hidden sm:block">
              <span className="inline-flex h-10 items-center gap-2 rounded-full border border-[#cbdcde] px-5 text-xs font-semibold text-[#0f2942] transition-all hover:bg-brand-50 active:scale-[.98]">
                <LogIn className="size-4" aria-hidden="true" />
                Login
              </span>
            </Link>
            <motion.button
              type="button"
              onClick={() => setOpen((value) => !value)}
              whileTap={{ scale: 0.9, rotate: 8 }}
              className="inline-flex size-10 items-center justify-center rounded-full border border-[#dce9ea] text-[#405b6c] md:hidden"
              aria-expanded={open}
              aria-label="Buka menu navigasi"
            >
              {open ? (
                <X className="size-5" aria-hidden="true" />
              ) : (
                <Menu className="size-5" aria-hidden="true" />
              )}
            </motion.button>
          </div>
        </div>

        <AnimatePresence initial={false}>
        {open && (
          <motion.nav initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22 }} className="overflow-hidden border-t border-[#dce9ea] bg-[#fafdfd] md:hidden">
            <div className="site-container flex flex-col py-2">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `rounded-lg px-2 py-2.5 ${navClass({ isActive })}`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <Link
                to="/login"
                onClick={() => setOpen(false)}
                className="mt-1 rounded-lg bg-brand-50 px-3 py-2.5 text-center text-sm font-medium text-brand-700"
              >
                Login
              </Link>
            </div>
          </motion.nav>
        )}
        </AnimatePresence>
      </header>

      <AnimatePresence mode="wait" initial={false}>
        <motion.main
          key={location.pathname}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.28, ease: 'easeOut' }}
          className="flex-1"
        >
          <Outlet />
        </motion.main>
      </AnimatePresence>

      <footer className="border-t border-[#dce9ea] bg-white">
        <div className="site-container grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3 sm:col-span-2">
            <div className="flex items-center gap-2">
              <span className="flex size-9 items-center justify-center rounded-full bg-[#0f2942] text-white">
                <Droplets className="size-5" aria-hidden="true" />
              </span>
              <span className="leading-tight">
                <span className="block font-editorial text-lg font-medium text-[#0f2942]">
                  {profile?.name || 'Tirta Mandiri'}
                </span>
                <span className="block text-xs text-slate-500">Depot Air Minum</span>
              </span>
            </div>
            <p className="max-w-sm text-sm text-slate-500">
              {profile?.description ||
                'Informasi depot belum dilengkapi. Silakan hubungi depot untuk informasi layanan.'}
            </p>
          </div>

          <div className="space-y-3 text-sm">
            <p className="text-xs font-semibold tracking-wide text-[#0f2942] uppercase">
              Navigasi
            </p>
            <div className="flex flex-col gap-2">
              {navItems.map((item) => (
                <Link key={item.to} to={item.to} className="text-[#627b8a] hover:text-brand-600">
                  {item.label}
                </Link>
              ))}
            </div>
          </div>

          <div className="space-y-3 text-sm">
            <p className="text-xs font-semibold tracking-wide text-slate-900 uppercase">
              Kontak
            </p>
            <ul className="space-y-2 text-[#627b8a]">
              <li className="flex items-start gap-2">
                <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>{profile?.address || 'Alamat depot belum diisi.'}</span>
              </li>
              <li className="flex items-start gap-2">
                <Phone className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>{profile?.phone || 'Nomor kontak belum diisi.'}</span>
              </li>
              <li className="flex items-start gap-2">
                <Instagram className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>{profile?.instagram || 'Media sosial belum diisi.'}</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-slate-100 py-4">
          <p className="site-container text-xs text-slate-400">
            © {new Date().getFullYear()} Depot Air Minum Tirta Mandiri. Air Bersih, Hidup
            Lebih Sehat.
          </p>
        </div>
      </footer>

      <PublicChatWidget />
    </div>
    </MotionConfig>
  )
}
