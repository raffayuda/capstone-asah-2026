import { cva } from 'class-variance-authority'
import { AlertCircle, CheckCircle2, Info } from 'lucide-react'

import { cn } from '@/lib/utils'

const alertVariants = cva(
  'flex w-full gap-3 rounded-[2px] border p-3.5 text-[13px]',
  {
    variants: {
      variant: {
        info: 'border-line bg-mist text-ink',
        warning: 'border-amber-200 bg-amber-50 text-amber-900',
        destructive: 'border-red-200 bg-red-50 text-red-800',
        success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      },
    },
    defaultVariants: {
      variant: 'info',
    },
  },
)

const icons = {
  info: Info,
  warning: AlertCircle,
  destructive: AlertCircle,
  success: CheckCircle2,
}

function Alert({ className, variant = 'info', children, ...props }) {
  const Icon = icons[variant] ?? Info

  return (
    <div className={cn(alertVariants({ variant }), className)} {...props}>
      <Icon className="mt-0.5 size-4 shrink-0" strokeWidth={1.6} aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">{children}</div>
    </div>
  )
}

function AlertTitle({ className, ...props }) {
  return <p className={cn('font-semibold', className)} {...props} />
}

function AlertDescription({ className, ...props }) {
  return <div className={cn('text-[12.5px] leading-5 opacity-90', className)} {...props} />
}

export { Alert, AlertTitle, AlertDescription }
