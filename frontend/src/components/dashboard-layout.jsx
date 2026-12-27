import * as DialogPrimitive from '@radix-ui/react-dialog'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BarChart3,
  Bot,
  Boxes,
  ChevronLeft,
  Droplets,
  FileText,
  FlaskConical,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Receipt,
  Send,
  ShoppingCart,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAuth } from '@/context/auth-context'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints } from '@/lib/api'
import { ROLE_LABEL } from '@/lib/constants'
import { initials } from '@/lib/format'
import { easeOut } from '@/lib/motion'
import { cn } from '@/lib/utils'

const navGroups = [
  {
    label: 'Operasional',
    items: [
      { to: '/dashboard', label: 'Ringkasan', icon: LayoutDashboard, end: true },
      {
        to: '/dashboard/transaksi',
        label: 'Transaksi',
        icon: Receipt,
      },
      { to: '/dashboard/pesanan', label: 'Pesanan', icon: ShoppingCart },
      { to: '/dashboard/pelanggan', label: 'Pelanggan', icon: UserRound },
      { to: '/dashboard/laporan', label: 'Laporan', icon: FileText, ownerOnly: true },
    ],
  },
  {
    label: 'Pengelolaan',
    items: [
      { to: '/dashboard/layanan', label: 'Layanan & Harga', icon: Boxes },
      { to: '/dashboard/kualitas-air', label: 'Kualitas Air & Filter', icon: FlaskConical },
      { to: '/dashboard/informasi-depot', label: 'Informasi Depot', icon: Droplets },
      { to: '/dashboard/faq', label: 'FAQ', icon: HelpCircle },
      { to: '/dashboard/pengguna', label: 'Pengguna', icon: Users, ownerOnly: true },
    ],
  },
  {
    label: 'Asisten',
    items: [
      {
        to: '/dashboard/chatbot',
        label: 'Asisten Depot',
        icon: MessageSquare,
      },
      {
        to: '/dashboard/telegram',
        label: 'Bot Telegram',
        icon: Send,
      },
      {
        to: '/dashboard/pengaturan-ai',
        label: 'Pengaturan Model AI',
        icon: Bot,
        ownerOnly: true,
      },
      {
        to: '/dashboard/analitik-ml',
        label: 'Dasbor ML (Streamlit)',
        icon: BarChart3,
      },
    ],
  },
]

const navItemClass = ({ isActive }, collapsed) =>
  cn(
    'flex items-center gap-3 rounded-[2px] border-l-2 px-3 py-2 text-[13px] font-medium transition-colors',
    isActive
      ? 'border-accent bg-accent-soft text-accent-dark'
      : 'border-transparent text-ink-soft hover:bg-mist hover:text-ink',
    collapsed && 'justify-center px-0',
  )

export function DashboardLayout() {
  const { user, isOwner, logout } = useAuth()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  const summary = useApiResource(({ signal }) =>
    api.get(endpoints.ordersSummary, { signal }),
  )
  const newOrderCount = summary.data?.data?.counts?.BARU ?? 0
  const dueSubscriptions = summary.data?.data?.subscriptionDue ?? 0
  const location = useLocation()

  useEffect(() => {
    summary.reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname])

  async function handleLogout() {
    await logout()
    navigate('/login', { replace: true })
  }

  const mobileItems = navGroups
    .flatMap((group) => group.items)
    .filter((item) => !item.ownerOnly || isOwner)

  return (
    <div className="flex min-h-svh bg-canvas">
      <aside
        className={cn(
          'hidden border-r border-line bg-white transition-[width] duration-200 lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:flex-col',
          collapsed ? 'lg:w-[76px]' : 'lg:w-[248px]',
        )}
      >
        <div className="flex h-[64px] shrink-0 items-center gap-2.5 border-b border-line px-4">
          <span className="grid size-8 shrink-0 place-items-center bg-ink text-white">
            <Droplets className="size-4" strokeWidth={1.6} aria-hidden="true" />
          </span>
          {!collapsed ? (
            <span className="min-w-0 leading-none">
              <span className="block truncate font-display text-[14px] font-medium tracking-tight text-ink">
                Tirta Mandiri
              </span>
              <span className="label-mono mt-1.5 block text-[8px] text-muted">
                Panel depot
              </span>
            </span>
          ) : null}
        </div>

        <nav className="sidebar-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-3">
          {navGroups.map((group) => {
            const items = group.items.filter((item) => !item.ownerOnly || isOwner)
            if (items.length === 0) return null

            return (
              <div key={group.label} className="space-y-0.5">
                {!collapsed ? (
                  <p className="label-mono px-3 pb-1 text-[8.5px] text-muted">
                    {group.label}
                  </p>
                ) : null}
                {items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    title={item.label}
                    className={(state) => navItemClass(state, collapsed)}
                  >
                    <item.icon className="size-4 shrink-0" strokeWidth={1.7} aria-hidden="true" />
                    {!collapsed ? <span className="truncate">{item.label}</span> : null}
                    {!collapsed && item.to === '/dashboard/pesanan' && newOrderCount > 0 ? (
                      <span className="ml-auto shrink-0 border border-line bg-white px-1.5 font-mono text-[9px] leading-4 text-ink">
                        {newOrderCount}
                      </span>
                    ) : null}
                    {!collapsed &&
                    item.to === '/dashboard/pelanggan' &&
                    dueSubscriptions > 0 ? (
                      <span className="ml-auto shrink-0 border border-amber-200 bg-amber-50 px-1.5 font-mono text-[9px] leading-4 text-amber-700">
                        {dueSubscriptions}
                      </span>
                    ) : null}
                  </NavLink>
                ))}
              </div>
            )
          })}
        </nav>

        <div className="shrink-0 border-t border-line p-2.5">
          <Button
            variant="ghost"
            size="sm"
            title={collapsed ? 'Perluas menu' : 'Ciutkan menu'}
            aria-label={collapsed ? 'Perluas menu' : 'Ciutkan menu'}
            className={cn('w-full justify-start', collapsed && 'justify-center px-0')}
            onClick={() => setCollapsed((value) => !value)}
          >
            <ChevronLeft
              className={cn('transition-transform duration-200', collapsed && 'rotate-180')}
              aria-hidden="true"
            />
            {!collapsed ? 'Ciutkan menu' : null}
          </Button>
        </div>
      </aside>

      <div
        className={cn(
          'flex min-w-0 flex-1 flex-col transition-[padding-left] duration-200',
          collapsed ? 'lg:pl-[76px]' : 'lg:pl-[248px]',
        )}
      >
        <header className="sticky top-0 z-30 flex h-[64px] items-center justify-between gap-4 border-b border-line bg-white px-4 sm:px-6">
          <div className="flex items-center gap-2 lg:hidden">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu navigasi"
            >
              <Menu aria-hidden="true" />
            </Button>
            <span className="grid size-8 place-items-center bg-ink text-white">
              <Droplets className="size-4" strokeWidth={1.6} aria-hidden="true" />
            </span>
            <span className="font-display text-[14px] font-medium tracking-tight text-ink">
              Tirta Mandiri
            </span>
          </div>

          <p className="hidden text-[12px] text-muted lg:block">
            Panel operasional depot
          </p>

          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex">
              <Link to="/">Lihat halaman publik</Link>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger className="inline-flex items-center gap-2 rounded-[2px] border border-line py-1.5 pr-2.5 pl-1.5 text-sm transition-colors hover:bg-mist">
                <span className="grid size-7 place-items-center bg-accent-soft font-mono text-[10px] font-semibold text-accent-dark">
                  {initials(user?.name)}
                </span>
                <span className="hidden text-left leading-tight sm:block">
                  <span className="block text-[12.5px] font-medium text-ink">
                    {user?.name || 'Pengguna'}
                  </span>
                  <span className="block text-[10.5px] text-muted">
                    {ROLE_LABEL[user?.role] || user?.role}
                  </span>
                </span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>{user?.username}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleLogout}>
                  <LogOut className="size-4" aria-hidden="true" />
                  Keluar
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <div className="flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </div>
      </div>

      <DialogPrimitive.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <AnimatePresence>
          {mobileOpen ? (
            <DialogPrimitive.Portal forceMount>
              <DialogPrimitive.Overlay asChild>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.22, ease: easeOut }}
                  className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px]"
                />
              </DialogPrimitive.Overlay>
              <DialogPrimitive.Content asChild>
                <motion.div
                  initial={{ x: '-100%', opacity: 0.6 }}
                  animate={{ x: 0, opacity: 1 }}
                  exit={{ x: '-100%', opacity: 0.6 }}
                  transition={{ duration: 0.28, ease: easeOut }}
                  className="fixed top-3 bottom-3 left-3 z-50 flex w-[calc(100%-2rem)] max-w-72 flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-lg focus:outline-none"
                >
                  <DialogHeader>
                    <DialogTitle>Menu navigasi</DialogTitle>
                    <DialogDescription>
                      Login sebagai {ROLE_LABEL[user?.role] || user?.role}.
                    </DialogDescription>
                  </DialogHeader>

                  <nav className="sidebar-scroll flex flex-1 flex-col gap-0.5 overflow-y-auto pr-1">
                    {mobileItems.map((item) => (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        onClick={() => setMobileOpen(false)}
                        className={(state) => navItemClass(state, false)}
                      >
                        <item.icon className="size-4 shrink-0" strokeWidth={1.7} aria-hidden="true" />
                        <span className="truncate">{item.label}</span>
                        {item.to === '/dashboard/pesanan' && newOrderCount > 0 ? (
                          <span className="ml-auto border border-line bg-white px-1.5 font-mono text-[9px] leading-4 text-ink">
                            {newOrderCount}
                          </span>
                        ) : null}
                        {item.to === '/dashboard/pelanggan' && dueSubscriptions > 0 ? (
                          <span className="ml-auto border border-amber-200 bg-amber-50 px-1.5 font-mono text-[9px] leading-4 text-amber-700">
                            {dueSubscriptions}
                          </span>
                        ) : null}
                      </NavLink>
                    ))}
                  </nav>

                  <DialogPrimitive.Close className="absolute top-4 right-4 rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:ring-2 focus-visible:ring-brand-200 focus-visible:outline-none">
                    <X className="size-4" aria-hidden="true" />
                    <span className="sr-only">Tutup</span>
                  </DialogPrimitive.Close>
                </motion.div>
              </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
          ) : null}
        </AnimatePresence>
      </DialogPrimitive.Root>
    </div>
  )
}
