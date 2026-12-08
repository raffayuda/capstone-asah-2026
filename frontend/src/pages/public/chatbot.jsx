import { motion } from 'framer-motion'
import { ArrowUpRight, MessagesSquare } from 'lucide-react'
import { Link } from 'react-router-dom'

import { ChatPanel } from '@/components/chat-panel'
import { Button } from '@/components/ui/button'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints } from '@/lib/api'
import { fadeUp } from '@/lib/motion'

export function ChatbotPublik() {
  const { data } = useApiResource(({ signal }) =>
    api.get(endpoints.publicAiStatus, { signal }),
  )

  const enabled = data?.data?.enabled ?? false

  return (
    <div>
      <section className="border-b border-line">
        <div className="site-container pt-12 pb-10 sm:pt-16 sm:pb-12">
          <motion.div
            initial="hidden"
            animate="visible"
            variants={{
              hidden: {},
              visible: { transition: { staggerChildren: 0.08 } },
            }}
            className="max-w-[44rem]"
          >
            <motion.p variants={fadeUp} className="label-mono text-accent">
              Asisten depot
            </motion.p>
            <motion.h1
              variants={fadeUp}
              className="display-page mt-5 text-ink"
            >
              Tanya asisten depot.
            </motion.h1>
            <motion.p variants={fadeUp} className="lede mt-6">
              Asisten menjawab dari informasi resmi depot: layanan, harga, jam
              buka, dan FAQ. Bila datanya belum ada, Anda diarahkan ke petugas.
            </motion.p>
          </motion.div>
        </div>
      </section>

      <section className="bg-white">
        <div className="site-container py-12 sm:py-16">
          <div className="mx-auto max-w-[860px]">
            <div className="flex flex-wrap items-center justify-between gap-3 border border-b-0 border-line bg-mist px-5 py-3">
              <span className="flex items-center gap-2">
                <MessagesSquare
                  className="size-4 text-accent"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
                <span className="label-mono text-[9.5px] text-ink">
                  Asisten depot
                </span>
              </span>
              <span className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={enabled ? 'size-1.5 bg-accent' : 'size-1.5 bg-muted'}
                />
                <span className="label-mono text-[9px] text-muted">
                  {enabled ? 'Aktif' : 'Belum aktif'}
                </span>
              </span>
            </div>

            <div className="border border-line bg-white p-4 sm:p-5">
              {enabled ? (
                <ChatPanel
                  endpoint={endpoints.publicAiChat}
                  historyEndpoint={endpoints.publicAiHistory}
                  sessionStorageKey="tm_public_chat_session"
                  emptyHint="Tanya harga, jam buka, atau layanan depot. Riwayat tersimpan otomatis."
                  className="h-[520px]"
                />
              ) : (
                <div className="flex flex-col items-center gap-4 px-4 py-16 text-center">
                  <span className="grid size-12 place-items-center border border-line bg-paper text-muted">
                    <MessagesSquare
                      className="size-5"
                      strokeWidth={1.6}
                      aria-hidden="true"
                    />
                  </span>
                  <div>
                    <p className="font-display text-[18px] text-ink">
                      Asisten belum tersedia
                    </p>
                    <p className="mx-auto mt-2 max-w-[44ch] text-[13px] leading-6 text-muted">
                      Layanan asisten sedang tidak aktif. Gunakan halaman FAQ
                      atau hubungi depot secara langsung.
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button asChild size="sm" variant="outline">
                      <Link to="/faq">Buka FAQ</Link>
                    </Button>
                    <Button asChild size="sm">
                      <Link to="/tentang-kami">
                        Hubungi depot
                        <ArrowUpRight aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-[62ch] text-[11.5px] leading-5 text-muted">
                Jawaban diambil dari informasi resmi depot. Unggahan bukti
                pembayaran dan data transaksi tidak pernah dikirim ke layanan AI.
              </p>
              <Link
                to="/faq"
                className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink transition-colors hover:text-accent"
              >
                Lihat FAQ
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
