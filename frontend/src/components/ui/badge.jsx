import { cva } from 'class-variance-authority'

import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 font-mono text-[10px] font-medium tracking-[0.08em] uppercase',
  {
    variants: {
      variant: {
        default: 'border-ink bg-ink text-white',
        secondary: 'border-line bg-mist text-ink-soft',
        outline: 'border-line-strong bg-transparent text-muted',
        success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
        warning: 'border-amber-200 bg-amber-50 text-amber-800',
        destructive: 'border-red-200 bg-red-50 text-red-700',
        info: 'border-brand-200 bg-accent-soft text-accent-dark',
        neutral: 'border-line bg-mist text-muted',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

function Badge({ className, variant, ...props }) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { Badge, badgeVariants }
