import { Droplet } from 'lucide-react'
import { motion } from 'framer-motion'

import { AsyncBoundary } from '@/components/state-blocks'
import { api, endpoints } from '@/lib/api'
import { useApiResource } from '@/hooks/useApiResource'
import { formatRupiah } from '@/lib/format'

const gridVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.07 } },
}

const cardVariants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: 'easeOut' } },
}

const headerVariants = {
  hidden: {},
  visible: {
    transition: { staggerChildren: 0.08, delayChildren: 0.05 },
  },
}

const headerLine = {
  hidden: { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: 'easeOut' } },
}

export function LayananPublik() {
  const products = useApiResource(({ signal }) =>
    api.get(endpoints.publicProducts, { signal }),
  )

  const services = products.data?.data ?? []

  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={headerVariants}
      className="bg-[#fafdfd] py-12 sm:py-16"
    >
      <div className="site-container space-y-10">
        <motion.div variants={headerLine} className="max-w-2xl space-y-3">
          <p className="editorial-label">Layanan Kami</p>
          <h1 className="text-4xl font-medium tracking-tight text-[#0f2942] sm:text-5xl">
            Daftar Layanan dan Harga
          </h1>
          <p className="max-w-xl text-sm leading-7 text-[#627b8a]">
            Harga di bawah ini merupakan harga yang dipublikasikan oleh depot. Hubungi
            depot untuk pemesanan dalam jumlah besar atau kebutuhan khusus.
          </p>
        </motion.div>

        <AsyncBoundary
          loading={products.loading}
          error={products.error}
          onRetry={products.reload}
          isEmpty={services.length === 0}
          loadingRows={4}
          emptyState={
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="border-y border-dashed border-[#cbdcde] bg-white px-6 py-12 text-center"
            >
              <p className="font-semibold text-[#0f2942]">
                Belum ada layanan yang dipublikasikan
              </p>
              <p className="mt-1 text-sm text-[#627b8a]">
                Hubungi depot untuk informasi layanan dan harga terbaru.
              </p>
            </motion.div>
          }
        >
          <motion.div
            variants={gridVariants}
            initial="hidden"
            animate="visible"
            className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3"
          >
            {services.map((service) => (
              <motion.article
                key={service.id}
                variants={cardVariants}
                whileHover={{ y: -4 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="flex flex-col border-t border-[#dce9ea] bg-white py-6"
              >
                <div className="flex items-center justify-between">
                  <span className="flex size-11 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                    <Droplet className="size-6" aria-hidden="true" />
                  </span>
                  <span className="text-xs text-[#627b8a]">Harga berlaku di depot</span>
                </div>

                <h2 className="mt-5 text-xl font-medium text-[#0f2942]">
                  {service.name}
                </h2>
                {service.description && (
                  <p className="mt-1 text-sm leading-6 text-[#627b8a]">
                    {service.description}
                  </p>
                )}

                <p className="mt-5 text-sm text-[#627b8a]">Mulai dari</p>
                <p className="text-2xl font-semibold text-[#0f2942]">
                  {formatRupiah(service.price)}
                </p>
              </motion.article>
            ))}
          </motion.div>
        </AsyncBoundary>
      </div>
    </motion.div>
  )
}