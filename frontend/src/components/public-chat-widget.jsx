import { motion } from 'framer-motion'
import { Maximize2, MessageSquare, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { ChatPanel } from '@/components/chat-panel'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints } from '@/lib/api'
import { cn } from '@/lib/utils'

/**
 * Widget chatbot melayang untuk halaman publik.
 *
 * Muncul di semua halaman publik kecuali halaman asisten penuh (`/chatbot`),
 * dan hanya ditampilkan bila layanan asisten benar-benar aktif, supaya tidak
 * ada tombol yang tampak berfungsi padahal belum siap.
 */
export function PublicChatWidget() {
  const [open, setOpen] = useState(false)
  const location = useLocation()

  const { data } = useApiResource(({ signal }) =>
    api.get(endpoints.publicAiStatus, { signal }),
  )

  const enabled = data?.data?.enabled ?? false

  const hiddenOn =
    location.pathname === '/chatbot' ||
    location.pathname === '/pesan' ||
    location.pathname.startsWith('/pesanan/')

  if (!enabled || hiddenOn) return null

  return (
    <>
      {/* Panel tetap ter-mount agar percakapan tidak hilang saat ditutup.
          `invisible` menyembunyikannya dari layout dan pembaca layar. */}
      <div
        role="dialog"
        aria-modal="false"
        aria-label="Asisten Depot"
        aria-hidden={!open}
        className={cn(
          'fixed right-4 bottom-24 z-50 w-[calc(100vw-2rem)] max-w-[384px] overflow-hidden border border-line bg-white shadow-[0_24px_60px_-24px_rgba(10,31,39,0.45)] transition-all duration-200 ease-out sm:right-6',
          open
            ? 'visible translate-y-0 opacity-100'
            : 'pointer-events-none invisible translate-y-3 opacity-0',
        )}
      >
        <div className="flex items-center justify-between gap-3 bg-ink px-4 py-3 text-white">
          <span className="leading-tight">
            <span className="label-mono block text-[9px] text-accent-bright">
              Asisten depot
            </span>
            <span className="mt-1.5 block text-[11px] text-white/60">
              Menjawab dari informasi resmi depot
            </span>
          </span>

          <span className="flex items-center gap-1">
            <Link
              to="/chatbot"
              className="p-1.5 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Buka halaman asisten penuh"
              title="Buka halaman penuh"
            >
              <Maximize2 className="size-4" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1.5 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Tutup asisten"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </span>
        </div>

        <div className="h-[26rem] max-h-[calc(100dvh-13rem)] p-3">
          <ChatPanel
            endpoint={endpoints.publicAiChat}
            historyEndpoint={endpoints.publicAiHistory}
            sessionStorageKey="tm_public_chat_session"
            emptyHint="Tanya harga, jam operasional, atau layanan depot di sini."
            compact
            className="h-full min-h-0"
          />
        </div>
      </div>

      <motion.button
        type="button"
        onClick={() => setOpen((value) => !value)}
        whileHover={{ y: -1 }}
        whileTap={{ scale: 0.97 }}
        aria-expanded={open}
        aria-label={open ? 'Tutup asisten depot' : 'Buka asisten depot'}
        className="fixed right-4 bottom-6 z-50 inline-flex h-11 items-center gap-2 border border-ink bg-ink px-4 text-[12px] font-semibold text-white shadow-lg transition-colors hover:bg-accent-dark sm:right-6"
      >
        {open ? (
          <X className="size-4" aria-hidden="true" />
        ) : (
          <MessageSquare className="size-4" strokeWidth={1.7} aria-hidden="true" />
        )}
        <span className="hidden sm:inline">{open ? 'Tutup' : 'Tanya asisten'}</span>
      </motion.button>
    </>
  )
}
