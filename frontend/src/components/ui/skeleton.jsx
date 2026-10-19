import { cn } from '@/lib/utils'

function Skeleton({ className, ...props }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-xl bg-slate-100', className)}
      {...props}
    />
  )
}

export { Skeleton }