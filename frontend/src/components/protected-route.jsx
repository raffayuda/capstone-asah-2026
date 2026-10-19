import { Navigate, useLocation } from 'react-router-dom'

import { LoadingState } from '@/components/state-blocks'
import { useAuth } from '@/context/auth-context'

export function ProtectedRoute({ children, ownerOnly = false }) {
  const { isAuthenticated, isOwner, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <LoadingState label="Memeriksa sesi pengguna" rows={2} />
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  }

  if (ownerOnly && !isOwner) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-amber-200 bg-amber-50 p-6">
        <h1 className="text-lg font-semibold text-amber-900">Akses ditolak</h1>
        <p className="mt-1 text-sm text-amber-800">
          Halaman ini hanya dapat diakses oleh pemilik depot.
        </p>
      </div>
    )
  }

  return children
}