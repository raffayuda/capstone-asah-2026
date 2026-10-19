import { forwardRef } from 'react'

import { cn } from '@/lib/utils'

function Input({ className, type = 'text', ...props }) {
  return (
    <input
      type={type}
      className={cn(
        'flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-xs transition-colors',
        'placeholder:text-slate-400',
        'focus-visible:border-brand-500 focus-visible:ring-2 focus-visible:ring-brand-100 focus-visible:outline-none',
        'disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400',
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
        'flex min-h-24 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-xs transition-colors',
        'placeholder:text-slate-400',
        'focus-visible:border-brand-500 focus-visible:ring-2 focus-visible:ring-brand-100 focus-visible:outline-none',
        'disabled:cursor-not-allowed disabled:bg-slate-50',
        'aria-[invalid=true]:border-red-400',
        className,
      )}
      {...props}
    />
  )
})

export { Input, Textarea }