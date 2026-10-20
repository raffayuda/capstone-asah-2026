import { AnimatePresence, motion } from 'framer-motion'
import { ArrowUpRight, HelpCircle, Minus, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { Reveal } from '@/components/public-ui'
import { AsyncBoundary } from '@/components/state-blocks'
import { Button } from '@/components/ui/button'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints } from '@/lib/api'
import { fadeUp } from '@/lib/motion'

function FaqRow({ faq, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <motion.div variants={fadeUp} className="border-b border-line">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="group flex w-full items-start justify-between gap-6 py-5 text-left"
      >
        <span className="flex items-start gap-3 text-[15px] leading-6 font-medium text-ink transition-colors group-hover:text-accent">
          <HelpCircle
            className="mt-0.5 size-4 shrink-0 text-line-strong transition-colors group-hover:text-accent"
            strokeWidth={1.6}
            aria-hidden="true"
          />
          {faq.question}
        </span>
        <span className="mt-0.5 grid size-6 shrink-0 place-items-center border border-line text-accent">
          {open ? (
            <Minus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
          ) : (
            <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
          )}
        </span>
      </button>

      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            key="answer"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <p className="max-w-[68ch] pb-5 pl-7 text-[13.5px] leading-7 text-muted">
              {faq.answer}
            </p>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.div>
  )
}

export function FaqPublik() {
  const faqs = useApiResource(({ signal }) =>
    api.get(endpoints.publicFaqs, { signal }),
  )

  const items = faqs.data?.data ?? []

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
            className="max-w-[42rem]"
          >
            <motion.p variants={fadeUp} className="label-mono text-accent">
              FAQ
            </motion.p>
            <motion.h1
              variants={fadeUp}
              className="display-page mt-5 text-ink"
            >
              Pertanyaan yang sering diajukan.
            </motion.h1>
            <motion.p variants={fadeUp} className="lede mt-6">
              Jawaban di bawah disusun oleh pemilik depot. Jika pertanyaan Anda
              belum tercantum, hubungi depot langsung.
            </motion.p>
          </motion.div>
        </div>
      </section>

      <section className="bg-white">
        <div className="site-container grid gap-12 py-12 sm:py-16 lg:grid-cols-[1.12fr_.88fr] lg:gap-16">
          <div>
            <div className="mb-6 flex items-baseline justify-between gap-6">
              <p className="label-mono text-muted">Daftar pertanyaan</p>
              <p className="label-mono text-muted">
                {items.length ? `${items.length} pertanyaan` : 'Belum ada data'}
              </p>
            </div>

            <AsyncBoundary
              loading={faqs.loading}
              error={faqs.error}
              onRetry={faqs.reload}
              isEmpty={items.length === 0}
              loadingRows={4}
              emptyState={
                <div className="border-y border-line py-12">
                  <p className="font-display text-[19px] text-ink">
                    Belum ada pertanyaan yang dipublikasikan
                  </p>
                  <p className="mt-2 max-w-[52ch] text-[13.5px] leading-6 text-muted">
                    Pemilik depot belum menambahkan FAQ. Sementara itu, Anda bisa
                    menghubungi depot atau memakai asisten untuk bertanya.
                  </p>
                  <div className="mt-6 flex flex-wrap gap-2">
                    <Button asChild size="sm">
                      <Link to="/tentang-kami">
                        Hubungi depot
                        <ArrowUpRight aria-hidden="true" />
                      </Link>
                    </Button>
                    <Button asChild size="sm" variant="outline">
                      <Link to="/chatbot">Tanya asisten</Link>
                    </Button>
                  </div>
                </div>
              }
            >
              <motion.div
                initial="hidden"
                animate="visible"
                variants={{
                  hidden: {},
                  visible: { transition: { staggerChildren: 0.05 } },
                }}
                className="border-t border-line"
              >
                {items.map((faq, index) => (
                  <FaqRow key={faq.id} faq={faq} defaultOpen={index === 0} />
                ))}
              </motion.div>
            </AsyncBoundary>
          </div>

          <Reveal delay={0.05} className="lg:sticky lg:top-24 lg:self-start">
            <div className="border border-line bg-mist p-6">
              <p className="label-mono text-accent">Belum terjawab?</p>
              <p className="mt-4 font-display text-[18px] leading-snug text-ink">
                Tanyakan langsung ke petugas depot.
              </p>
              <p className="mt-2 text-[13px] leading-6 text-muted">
                Pertanyaan soal harga, ketersediaan galon, atau layanan antar
                paling akurat dijawab oleh depot.
              </p>
              <div className="mt-6 flex flex-col gap-2">
                <Button asChild>
                  <Link to="/tentang-kami">
                    Hubungi depot
                    <ArrowUpRight aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to="/chatbot">Tanya asisten</Link>
                </Button>
              </div>
            </div>
          </Reveal>
        </div>
      </section>
    </div>
  )
}
