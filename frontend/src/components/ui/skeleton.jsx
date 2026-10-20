import { cn } from '@/lib/utils'

function Skeleton({ className, ...props }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-[2px] bg-mist', className)}
      {...props}
    />
  )
}

export { Skeleton }
