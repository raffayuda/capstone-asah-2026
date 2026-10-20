import { cn } from '@/lib/utils'

function Table({ className, ...props }) {
  return (
    <div className="w-full overflow-x-auto">
      <table className={cn('w-full caption-bottom text-sm', className)} {...props} />
    </div>
  )
}

function TableHeader({ className, ...props }) {
  return <thead className={cn('bg-mist', className)} {...props} />
}

function TableBody({ className, ...props }) {
  return (
    <tbody
      className={cn('divide-y divide-line [&_tr:last-child]:border-0', className)}
      {...props}
    />
  )
}

function TableRow({ className, ...props }) {
  return (
    <tr
      className={cn('transition-colors hover:bg-mist/70', className)}
      {...props}
    />
  )
}

function TableHead({ className, ...props }) {
  return (
    <th
      className={cn(
        'h-10 px-4 text-left align-middle font-mono text-[10px] font-medium tracking-[0.14em] text-muted uppercase whitespace-nowrap',
        className,
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }) {
  return (
    <td
      className={cn('px-4 py-3 align-middle text-[13px] text-ink-soft', className)}
      {...props}
    />
  )
}

function TableCaption({ className, ...props }) {
  return (
    <caption className={cn('mt-4 text-[12px] text-muted', className)} {...props} />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableCaption,
}
