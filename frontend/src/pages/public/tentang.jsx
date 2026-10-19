import { Clock, Droplet, Mail, MapPin, MessageCircle, Phone } from 'lucide-react'
import { motion } from 'framer-motion'

import { AsyncBoundary } from '@/components/state-blocks'
import { api, endpoints } from '@/lib/api'
import { OPENING_HOURS_DAYS } from '@/lib/constants'
import { useApiResource } from '@/hooks/useApiResource'

function ContactItem({ icon: Icon, label, value }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div>
        <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
          {label}
        </p>
        <p className="text-sm text-slate-800">
          {value || 'Belum diisi oleh pemilik depot'}
        </p>
      </div>
    </div>
  )
}

export function Tentang() {
  const profile = useApiResource(({ signal }) =>
    api.get(endpoints.publicProfile, { signal }),
  )

  const depot = profile.data?.data ?? null
  const openingHours = depot?.openingHours || null

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: 'easeOut' }}
      className="bg-[#fafdfd] py-12 sm:py-16"
    >
      <div className="site-container space-y-12">
        <AsyncBoundary
          loading={profile.loading}
          error={profile.error}
          onRetry={profile.reload}
          loadingRows={3}
        >
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
            className="grid items-center gap-10 border-b border-[#dce9ea] bg-white pb-12 lg:grid-cols-2 lg:pb-16"
          >
            <div className="space-y-4">
              <span className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-xs font-medium text-brand-700">
                <Droplet className="size-4" aria-hidden="true" />
                Tentang Kami
              </span>
              <h1 className="text-4xl font-medium tracking-tight text-[#0f2942] sm:text-5xl">
                {depot?.name || 'Depot Air Minum Tirta Mandiri'}
              </h1>
              <p className="max-w-xl text-sm leading-7 text-[#627b8a]">
                {depot?.description ||
                  'Deskripsi depot belum dilengkapi oleh pemilik depot. Informasi ini dapat diperbarui melalui panel depot.'}
              </p>
            </div>
            <div className="hero-photo flex min-h-[260px] items-center justify-center rounded-xl">
              <Droplet className="size-16 text-white" aria-hidden="true" />
            </div>
          </motion.section>

          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08, ease: 'easeOut' }}
            className="space-y-5"
          >
            <h2 className="text-3xl font-medium text-[#0f2942]">Informasi depot</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <ContactItem icon={MapPin} label="Alamat" value={depot?.address} />
              <ContactItem icon={Phone} label="Telepon" value={depot?.phone} />
              <ContactItem
                icon={MessageCircle}
                label="WhatsApp"
                value={depot?.whatsapp}
              />
              <ContactItem icon={Mail} label="Email" value={depot?.email} />
            </div>
          </motion.section>

          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.16, ease: 'easeOut' }}
            className="space-y-5"
          >
            <h2 className="flex items-center gap-2 text-3xl font-medium text-[#0f2942]">
              <Clock className="size-5 text-brand-600" aria-hidden="true" />
              Jam Operasional
            </h2>
            <div className="overflow-hidden border-y border-[#dce9ea] bg-white">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-[#e8f0f1]">
                  {OPENING_HOURS_DAYS.map((day) => (
                    <tr key={day}>
                      <th
                        scope="row"
                        className="w-40 px-5 py-3 text-left font-medium text-slate-600"
                      >
                        {day}
                      </th>
                      <td className="px-5 py-3 text-slate-800">
                        {openingHours?.[day] || 'Belum ditentukan'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </motion.section>
        </AsyncBoundary>
      </div>
    </motion.div>
  )
}
