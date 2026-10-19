import { motion } from 'framer-motion'
import { Maximize2, MessageCircle, X } from 'lucide-react'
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
 * dan hanya ditampilkan bila layanan asisten benar-benar aktif — supaya tidak
 * ada tombol yang tampak berfungsi padahal belum siap.
 */
export function PublicChatWidget() {
  const [open, setOpen] = useState(false)
  const location = useLocation()

  const { data } = useApiResource(({ signal }) =>
    api.get(endpoints.publicAiStatus, { signal }),
  )

  const enabled = data?.data?.enabled ?? false

  if (!enabled || location.pathname === '/chatbot') return null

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
          'fixed right-4 bottom-24 z-50 w-[calc(100vw-2rem)] max-w-sm overflow-hidden rounded-3xl border border-[#dce9ea] bg-white shadow-2xl transition-all duration-200 ease-out sm:right-6',
          open
            ? 'visible translate-y-0 opacity-100'
            : 'pointer-events-none invisible translate-y-3 opacity-0',
        )}
      >
        <div className="flex items-center justify-between gap-3 bg-[#0f2942] px-4 py-3 text-white">
          <span className="leading-tight">
            <span className="block text-sm font-semibold">Asisten Depot</span>
            <span className="block text-[11px] text-white/70">
              Menjawab dari informasi resmi depot
            </span>
          </span>

          <span className="flex items-center gap-1">
            <Link
              to="/chatbot"
              className="rounded-lg p-1.5 transition-colors hover:bg-white/10"
              aria-label="Buka halaman asisten penuh"
              title="Buka halaman penuh"
            >
              <Maximize2 className="size-4" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1.5 transition-colors hover:bg-white/10"
              aria-label="Tutup asisten"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </span>
        </div>

        <div className="h-[30rem] max-h-[calc(100dvh-13rem)] p-4">
          <ChatPanel
            endpoint={endpoints.publicAiChat}
            emptyHint="Tanya harga, jam operasional, atau layanan depot di sini."
            compact
            className="h-full min-h-0"
          />
        </div>
      </div>

      <motion.button
        type="button"
        onClick={() => setOpen((value) => !value)}
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.94 }}
        aria-expanded={open}
        aria-label={open ? 'Tutup asisten depot' : 'Buka asisten depot'}
        className={cn(
          'fixed right-4 bottom-6 z-50 inline-flex items-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-white shadow-xl transition-colors sm:right-6',
          open ? 'bg-[#16395c] hover:bg-[#0f2942]' : 'bg-[#0f2942] hover:bg-[#16395c]',
        )}
      >
        {open ? (
          <X className="size-5" aria-hidden="true" />
        ) : (
          <MessageCircle className="size-5" aria-hidden="true" />
        )}
        <span className="hidden sm:inline">{open ? 'Tutup' : 'Tanya Asisten'}</span>
      </motion.button>
    </>
  )
}
