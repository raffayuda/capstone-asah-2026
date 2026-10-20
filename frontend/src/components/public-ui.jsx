import { motion } from 'framer-motion'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'

import { fadeUp } from '@/lib/motion'
import { cn } from '@/lib/utils'

/**
 * Primitif tampilan halaman publik.
 *
 * Semua halaman publik memakai satu bahasa visual: garis rambut, label
 * monospace, dan satu aksen aqua. Komponen di sini menjaga agar ritme itu
 * tidak diulang-ulang secara manual di setiap halaman.
 */

export function Reveal({ children, className, amount = 0.2, delay = 0, ...props }) {
  return (
    <motion.div
      variants={{
        hidden: fadeUp.hidden,
        visible: {
          ...fadeUp.visible,
          transition: { ...fadeUp.visible.transition, delay },
        },
      }}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount }}
      className={className}
      {...props}
    >
      {children}
    </motion.div>
  )
}

/**
 * Judul bagian dengan tumpukan vertikal: label, judul, lalu penjelasan.
 * Sengaja tidak memakai pola "judul kiri, paragraf kanan" agar setiap bagian
 * punya struktur yang sama dan mudah dipindai.
 */
export function SectionHead({
  label,
  title,
  description,
  className,
  headingClassName,
  id,
}) {
  return (
    <div className={cn('max-w-3xl', className)}>
      {label ? <p className="label-mono text-accent">{label}</p> : null}
      <h2
        id={id}
        className={cn('display-section text-ink', label && 'mt-5', headingClassName)}
      >
        {title}
      </h2>
      {description ? <p className="lede mt-5">{description}</p> : null}
    </div>
  )
}

export function ArrowLink({ to, children, className }) {
  return (
    <Link
      to={to}
      className={cn(
        'group inline-flex items-center gap-2 text-[13px] font-semibold tracking-wide text-ink transition-colors hover:text-accent',
        className,
      )}
    >
      {children}
      <ArrowRight
        className="size-4 transition-transform duration-300 group-hover:translate-x-1"
        aria-hidden="true"
      />
    </Link>
  )
}

/**
 * Satu baris data bergaya buku besar: label mono di kiri, nilai tegas di kanan.
 * Nilai kosong tetap ditampilkan apa adanya agar tidak pernah mengarang data.
 */
export function InfoRow({
  label,
  value,
  href,
  empty = 'Belum diisi oleh pemilik depot',
}) {
  return (
    <div className="grid gap-1 py-4 sm:grid-cols-[150px_1fr] sm:items-baseline sm:gap-6">
      <dt className="label-mono text-muted">{label}</dt>
      <dd className="text-[15px] leading-7 text-ink">
        {value ? (
          href ? (
            <a
              href={href}
              className="underline decoration-line-strong decoration-1 underline-offset-4 transition-colors hover:decoration-accent"
            >
              {value}
            </a>
          ) : (
            value
          )
        ) : (
          <span className="text-muted">{empty}</span>
        )}
      </dd>
    </div>
  )
}

export function Photo({
  src,
  alt,
  width,
  height,
  className,
  imgClassName,
  eager = false,
}) {
  return (
    <div className={cn('overflow-hidden bg-mist', className)}>
      <img
        src={src}
        alt={alt}
        width={width}
        height={height}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={eager ? 'high' : undefined}
        className={cn('h-full w-full object-cover', imgClassName)}
      />
    </div>
  )
}
