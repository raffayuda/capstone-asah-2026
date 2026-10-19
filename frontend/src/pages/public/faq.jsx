import { HelpCircle, Minus, Plus } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { useState } from 'react'

import { AsyncBoundary } from '@/components/state-blocks'
import { api, endpoints } from '@/lib/api'
import { useApiResource } from '@/hooks/useApiResource'

const listVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06 } },
}

const itemVariants = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.35, ease: 'easeOut' } },
}

const headerVariants = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.45, ease: 'easeOut', staggerChildren: 0.08 },
  },
}

const headerLine = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: 'easeOut' } },
}

function FaqItem({ faq, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <motion.div
      variants={itemVariants}
      className="border-b border-[#dce9ea] bg-white"
    >
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="group flex w-full cursor-pointer items-center justify-between gap-4 py-5 text-left"
      >
        <span className="text-base font-medium text-[#0f2942] transition-colors group-hover:text-brand-700 sm:text-lg">
          {faq.question}
        </span>
        <motion.span
          animate={{ rotate: open ? 90 : 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="flex size-8 shrink-0 items-center justify-center rounded-full border border-[#cbdcde] text-brand-600"
        >
          {open ? (
            <Minus className="size-4" aria-hidden="true" />
          ) : (
            <Plus className="size-4" aria-hidden="true" />
          )}
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="answer"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <p className="max-w-3xl border-t border-[#e8f0f1] py-4 text-sm leading-7 text-[#627b8a]">
              {faq.answer}
            </p>
          </motion.div>
        )}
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
    <motion.div
      initial="hidden"
      animate="visible"
      variants={headerVariants}
      className="bg-[#fafdfd] py-12 sm:py-16"
    >
      <div className="site-container space-y-10">
        <motion.div variants={headerLine} className="max-w-2xl space-y-3">
          <p className="editorial-label">FAQ</p>
          <h1 className="text-4xl font-medium tracking-tight text-[#0f2942] sm:text-5xl">
            Pertanyaan yang Sering Diajukan
          </h1>
          <p className="max-w-xl text-sm leading-7 text-[#627b8a]">
            Informasi berikut disusun oleh pemilik depot. Jika jawaban Anda tidak
            ditemukan, silakan hubungi depot secara langsung.
          </p>
        </motion.div>

        <AsyncBoundary
          loading={faqs.loading}
          error={faqs.error}
          onRetry={faqs.reload}
          isEmpty={items.length === 0}
          loadingRows={4}
          emptyState={
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="flex flex-col items-center gap-3 border-y border-dashed border-[#cbdcde] bg-white px-6 py-12 text-center"
            >
              <HelpCircle className="size-8 text-slate-300" aria-hidden="true" />
              <p className="font-semibold text-[#0f2942]">Belum ada FAQ</p>
              <p className="text-sm text-[#627b8a]">
                Pemilik depot belum menambahkan pertanyaan yang dipublikasikan.
              </p>
            </motion.div>
          }
        >
          <motion.div
            variants={listVariants}
            initial="hidden"
            animate="visible"
            className="border-t border-[#dce9ea]"
          >
            {items.map((faq, index) => (
              <FaqItem key={faq.id} faq={faq} defaultOpen={index === 0} />
            ))}
          </motion.div>
        </AsyncBoundary>
      </div>
    </motion.div>
  )
}