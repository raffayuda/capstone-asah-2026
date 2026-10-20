import { forwardRef } from 'react'

import { cn } from '@/lib/utils'

function Input({ className, type = 'text', ...props }) {
  return (
    <input
      type={type}
      className={cn(
        'flex h-10 w-full rounded-[2px] border border-line-strong bg-white px-3 py-2 text-[13.5px] text-ink transition-colors',
        'placeholder:text-muted/70',
        'focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/15 focus-visible:outline-none',
        'disabled:cursor-not-allowed disabled:bg-mist disabled:text-muted',
        'aria-[invalid=true]:border-red-400 aria-[invalid=true]:ring-red-100',
        className,
      )}
      {...props}
    />
  )
}

const Textarea = forwardRef(function Textarea({ className, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      className={cn(
        'flex min-h-24 w-full rounded-[2px] border border-line-strong bg-white px-3 py-2 text-[13.5px] leading-6 text-ink transition-colors',
        'placeholder:text-muted/70',
        'focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/15 focus-visible:outline-none',
        'disabled:cursor-not-allowed disabled:bg-mist',
        'aria-[invalid=true]:border-red-400',
        className,
      )}
      {...props}
    />
  )
})

export { Input, Textarea }
