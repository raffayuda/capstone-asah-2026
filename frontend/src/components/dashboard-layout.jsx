import {
  Bot,
  Boxes,
  ChevronLeft,
  Droplets,
  FileText,
  Gauge,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Receipt,
  ShoppingCart,
  Users,
} from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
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
import { ROLE_LABEL } from '@/lib/constants'
import { initials } from '@/lib/format'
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
      { to: '/dashboard/pesanan', label: 'Pesanan WhatsApp', icon: ShoppingCart },
      { to: '/dashboard/laporan', label: 'Laporan', icon: FileText, ownerOnly: true },
    ],
  },
  {
    label: 'Pengelolaan',
    items: [
      { to: '/dashboard/layanan', label: 'Layanan & Harga', icon: Boxes },
      { to: '/dashboard/informasi-depot', label: 'Informasi Depot', icon: Droplets },
      { to: '/dashboard/faq', label: 'FAQ', icon: HelpCircle },
      { to: '/dashboard/pengguna', label: 'Pengguna', icon: Users, ownerOnly: true },
    ],
  },
  {
    label: 'Lainnya',
    items: [
      {
        to: '/dashboard/chatbot',
        label: 'Asisten Depot',
        icon: MessageSquare,
      },
      {
        to: '/dashboard/pengaturan-ai',
        label: 'Pengaturan Model AI',
        icon: Bot,
        ownerOnly: true,
      },
    ],
  },
]

export function DashboardLayout() {
  const { user, isOwner, logout } = useAuth()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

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
          'hidden shrink-0 flex-col border-r border-slate-200 bg-white transition-all lg:sticky lg:top-0 lg:flex lg:h-svh lg:self-start',
          collapsed ? 'lg:w-20' : 'lg:w-64',
        )}
      >
        <div className="flex h-16 items-center gap-2 border-b border-slate-100 px-4">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
            <Droplets className="size-5" aria-hidden="true" />
          </span>
          {!collapsed && (
            <span className="leading-tight">
              <span className="block text-sm font-bold text-slate-900">Tirta Mandiri</span>
              <span className="block text-xs text-slate-500">Panel Depot</span>
            </span>
          )}
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto p-3">
          {navGroups.map((group) => {
            const items = group.items.filter((item) => !item.ownerOnly || isOwner)
            if (items.length === 0) return null

            return (
              <div key={group.label} className="space-y-1">
                {!collapsed && (
                  <p className="px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                    {group.label}
                  </p>
                )}
                {items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    title={item.label}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-brand-50 text-brand-700'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                        collapsed && 'justify-center px-0',
                      )
                    }
                  >
                    <item.icon className="size-4 shrink-0" aria-hidden="true" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </NavLink>
                ))}
              </div>
            )
          })}
        </nav>

        <div className="border-t border-slate-100 p-3">
          <Button
            variant="ghost"
            size="sm"
            className={cn('w-full', collapsed && 'px-0')}
            onClick={() => setCollapsed((value) => !value)}
          >
            <ChevronLeft
              className={cn('transition-transform', !collapsed && 'rotate-180')}
              aria-hidden="true"
            />
            {!collapsed && 'Ciutkan menu'}
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-2 lg:hidden">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu navigasi"
            >
              <Menu aria-hidden="true" />
            </Button>
            <span className="flex size-9 items-center justify-center rounded-xl bg-brand-600 text-white">
              <Droplets className="size-5" aria-hidden="true" />
            </span>
            <span className="text-sm font-bold text-slate-900">Tirta Mandiri</span>
          </div>

          <div className="hidden items-center gap-2 text-sm text-slate-500 lg:flex">
            <Gauge className="size-4" aria-hidden="true" />
            <span>Panel operasional depot</span>
          </div>

          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/">Lihat halaman publik</Link>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger className="inline-flex items-center gap-2 rounded-xl border border-slate-200 py-1.5 pr-2 pl-1.5 text-sm transition-colors hover:bg-slate-50">
                <span className="flex size-7 items-center justify-center rounded-lg bg-brand-100 text-xs font-bold text-brand-700">
                  {initials(user?.name)}
                </span>
                <span className="hidden text-left leading-tight sm:block">
                  <span className="block font-medium text-slate-800">
                    {user?.name || 'Pengguna'}
                  </span>
                  <span className="block text-xs text-slate-500">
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

        <div className="flex-1 p-4 sm:p-6">
          <Outlet />
        </div>
      </div>

      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogContent className="top-3 bottom-3 left-3 max-w-72 translate-y-0">
          <DialogHeader>
            <DialogTitle>Menu Navigasi</DialogTitle>
            <DialogDescription>
              Login sebagai {ROLE_LABEL[user?.role] || user?.role}.
            </DialogDescription>
          </DialogHeader>

          <nav className="flex flex-col gap-1 overflow-y-auto">
            {mobileItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-brand-50 text-brand-700'
                      : 'text-slate-600 hover:bg-slate-100',
                  )
                }
              >
                <item.icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </DialogContent>
      </Dialog>
    </div>
  )
}