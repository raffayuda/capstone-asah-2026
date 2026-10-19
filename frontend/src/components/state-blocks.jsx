import { AlertCircle, Inbox, RefreshCw } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

export function LoadingState({ label = 'Memuat data…', rows = 3 }) {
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
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-red-100 bg-red-50/60 px-6 py-10 text-center">
      <span className="flex size-11 items-center justify-center rounded-full bg-red-100 text-red-600">
        <AlertCircle className="size-5" aria-hidden="true" />
      </span>
      <div>
        <p className="font-semibold text-red-800">Gagal memuat data</p>
        <p className="mt-1 text-sm text-red-700">
          {error?.message || 'Terjadi kesalahan. Silakan coba lagi.'}
        </p>
      </div>
      {onRetry && (
        <Button variant="outline" onClick={onRetry}>
          <RefreshCw aria-hidden="true" />
          Coba lagi
        </Button>
      )}
    </div>
  )
}

export function EmptyState({ title, description, action, icon: Icon = Inbox }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-12 text-center">
      <span className="flex size-11 items-center justify-center rounded-full bg-white text-slate-400 shadow-xs">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div>
        <p className="font-semibold text-slate-800">{title}</p>
        {description && (
          <p className="mt-1 text-sm text-slate-500">{description}</p>
        )}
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