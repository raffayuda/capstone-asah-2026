import { motion } from 'framer-motion'
import { MessageCircle } from 'lucide-react'

import { ChatPanel } from '@/components/chat-panel'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints } from '@/lib/api'

const fade = {
  hidden: { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: 'easeOut' } },
}

export function ChatbotPublik() {
  const { data } = useApiResource(({ signal }) =>
    api.get(endpoints.publicAiStatus, { signal }),
  )

  const enabled = data?.data?.enabled ?? false

  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.08 } } }}
      className="bg-[#fafdfd] py-12 sm:py-16"
    >
      <div className="site-container space-y-8">
        <motion.div variants={fade} className="max-w-2xl space-y-3">
          <p className="editorial-label">Asisten Depot</p>
          <h1 className="text-4xl font-medium tracking-tight text-[#0f2942] sm:text-5xl">
            Tanya Asisten Kami
          </h1>
          <p className="max-w-xl text-sm leading-7 text-[#627b8a]">
            Asisten ini menjawab berdasarkan informasi resmi depot seperti layanan,
            harga yang dipublikasikan, jam operasional, dan FAQ. Jika informasinya belum
            tersedia, asisten akan mengarahkan Anda menghubungi petugas depot.
          </p>
        </motion.div>

        <motion.div
          variants={fade}
          className="rounded-3xl border border-[#dce9ea] bg-white p-5 shadow-xs sm:p-6"
        >
          {!enabled ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <MessageCircle className="size-6" aria-hidden="true" />
              </span>
              <p className="font-semibold text-[#0f2942]">Asisten belum aktif</p>
              <p className="max-w-md text-sm text-[#627b8a]">
                Layanan asisten sedang belum tersedia. Silakan gunakan halaman FAQ atau
                hubungi depot secara langsung.
              </p>
            </div>
          ) : (
            <ChatPanel
              endpoint={endpoints.publicAiChat}
              emptyHint="Tulis pertanyaan Anda tentang depot, layanan, atau harga."
              className="h-[560px]"
            />
          )}
        </motion.div>
      </div>
    </motion.div>
  )
}
