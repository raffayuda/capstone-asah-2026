import { cn } from '@/lib/utils'

function Table({ className, ...props }) {
  return (
    <div className="w-full overflow-x-auto">
      <table className={cn('w-full caption-bottom text-sm', className)} {...props} />
    </div>
  )
}

function TableHeader({ className, ...props }) {
  return <thead className={cn('bg-slate-50', className)} {...props} />
}

function TableBody({ className, ...props }) {
  return (
    <tbody
      className={cn('divide-y divide-slate-100 [&_tr:last-child]:border-0', className)}
      {...props}
    />
  )
}

function TableRow({ className, ...props }) {
  return (
    <tr
      className={cn('transition-colors hover:bg-slate-50/70', className)}
      {...props}
    />
  )
}

function TableHead({ className, ...props }) {
  return (
    <th
      className={cn(
        'h-11 px-4 text-left align-middle text-xs font-semibold tracking-wide text-slate-500 uppercase whitespace-nowrap',
        className,
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }) {
  return (
    <td className={cn('px-4 py-3 align-middle text-slate-700', className)} {...props} />
  )
}

function TableCaption({ className, ...props }) {
  return (
    <caption
      className={cn('mt-4 text-sm text-slate-500', className)}
      {...props}
    />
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