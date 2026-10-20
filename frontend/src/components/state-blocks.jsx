import { AlertCircle, Inbox, RefreshCw } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

export function LoadingState({ label = 'Memuat data', rows = 3 }) {
  return (
    <div className="space-y-3" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }).map((_, index) => (
        <Skeleton key={index} className="h-16 w-full" />
      ))}
    </div>
  )
}

export function ErrorState({ error, onRetry }) {
  return (
    <div
      className="flex flex-col items-start gap-4 border border-red-200 bg-red-50/60 px-5 py-6"
      role="alert"
    >
      <span className="grid size-9 place-items-center border border-red-200 bg-white text-red-600">
        <AlertCircle className="size-4" strokeWidth={1.6} aria-hidden="true" />
      </span>
      <div>
        <p className="font-display text-[15px] text-red-900">Gagal memuat data</p>
        <p className="mt-1 max-w-[52ch] text-[12.5px] leading-6 text-red-800">
          {error?.message || 'Terjadi kesalahan. Silakan coba lagi.'}
        </p>
      </div>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw aria-hidden="true" />
          Coba lagi
        </Button>
      ) : null}
    </div>
  )
}

export function EmptyState({ title, description, action, icon: Icon = Inbox }) {
  return (
    <div className="flex flex-col items-start gap-4 border border-dashed border-line-strong bg-paper px-6 py-10">
      <span className="grid size-9 place-items-center border border-line bg-white text-muted">
        <Icon className="size-4" strokeWidth={1.6} aria-hidden="true" />
      </span>
      <div>
        <p className="font-display text-[15px] text-ink">{title}</p>
        {description ? (
          <p className="mt-1 max-w-[52ch] text-[12.5px] leading-6 text-muted">
            {description}
          </p>
        ) : null}
      </div>
      {action}
    </div>
  )
}

export function AsyncBoundary({
  loading,
  error,
  isEmpty,
  onRetry,
  loadingRows,
  emptyState,
  children,
}) {
  if (loading) return <LoadingState rows={loadingRows} />
  if (error) return <ErrorState error={error} onRetry={onRetry} />
  if (isEmpty) return emptyState
  return children
}
