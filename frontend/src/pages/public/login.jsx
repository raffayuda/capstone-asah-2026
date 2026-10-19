import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, Droplets, Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { z } from 'zod'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/context/auth-context'

const schema = z.object({
  email: z.string().min(1, 'Email wajib diisi').email('Format email tidak valid'),
  password: z.string().min(1, 'Kata sandi wajib diisi'),
})

export function Login() {
  const { login, isAuthenticated, loading: sessionLoading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [submitError, setSubmitError] = useState(null)
  const [showPassword, setShowPassword] = useState(false)
  const [capsLockOn, setCapsLockOn] = useState(false)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  })

  const redirectTo = location.state?.from || '/dashboard'

  if (!sessionLoading && isAuthenticated) {
    return <Navigate to={redirectTo} replace />
  }

  async function onSubmit(values) {
    setSubmitError(null)
    try {
      const user = await login(values.email, values.password)
      navigate(user?.role === 'STAFF' ? '/dashboard/transaksi' : redirectTo, {
        replace: true,
      })
    } catch (error) {
      setSubmitError(error?.message || 'Gagal masuk. Silakan coba lagi.')
    }
  }

  function trackCapsLock(event) {
    if (typeof event.getModifierState === 'function') {
      setCapsLockOn(event.getModifierState('CapsLock'))
    }
  }

  return (
    <div className="grid bg-canvas lg:min-h-[100dvh] lg:grid-cols-[1.05fr_1fr]">
      {/* Panel identitas depot */}
      <aside className="relative flex flex-col gap-5 overflow-hidden bg-brand-900 px-4 py-5 text-white sm:px-8 sm:py-7 lg:justify-between lg:gap-10 lg:px-10 lg:py-12">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-80"
          style={{
            background:
              'radial-gradient(75% 55% at 12% 8%, rgba(69,131,146,0.38), transparent 62%)',
          }}
        />

        <div className="relative">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-xl border border-white/25 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-white/10 active:scale-[.98]"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Kembali ke halaman utama
          </Link>
        </div>

        <div className="relative flex items-center gap-3 lg:block lg:space-y-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20 lg:size-12">
            <Droplets className="size-5 lg:size-6" aria-hidden="true" />
          </span>

          <h1 className="font-editorial text-xl leading-tight tracking-tight sm:text-3xl lg:text-4xl">
            Depot Air Minum <br className="hidden lg:block" />
            Tirta Mandiri
          </h1>

          <p className="hidden max-w-sm text-sm leading-6 text-white/75 lg:block">
            Panel internal untuk mencatat transaksi, memeriksa bukti pembayaran, dan
            memantau pemasukan depot.
          </p>
        </div>

        <p className="relative hidden text-xs text-white/50 lg:block">
          Akses terbatas untuk pemilik dan petugas depot.
        </p>
      </aside>

      {/* Formulir masuk */}
      <main className="flex items-center justify-center px-4 py-8 sm:px-10 sm:py-10">
        <div className="w-full max-w-sm">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Masuk ke panel depot
          </h2>
          <p className="mt-1.5 text-sm leading-6 text-slate-500">
            Gunakan akun internal yang dibuat oleh pemilik depot.
          </p>

          <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-5" noValidate>
            {submitError && (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{submitError}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                autoFocus
                placeholder="nama@depot.example"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'email-error' : undefined}
                {...register('email')}
              />
              {errors.email && (
                <p id="email-error" className="text-xs font-medium text-red-600">
                  {errors.email.message}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Kata sandi</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="pr-11"
                  placeholder="Masukkan kata sandi"
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? 'password-error' : undefined}
                  onKeyUp={trackCapsLock}
                  onKeyDown={trackCapsLock}
                  {...register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-slate-500 transition-colors hover:text-slate-800 focus-visible:ring-2 focus-visible:ring-brand-200 focus-visible:outline-none"
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              {errors.password && (
                <p id="password-error" className="text-xs font-medium text-red-600">
                  {errors.password.message}
                </p>
              )}

              {capsLockOn && (
                <p className="text-xs text-amber-700" role="status">
                  Caps Lock sedang aktif.
                </p>
              )}
            </div>

            <Button
              type="submit"
              className="w-full active:scale-[.99]"
              loading={isSubmitting}
            >
              Masuk
            </Button>
          </form>

          <p className="mt-6 border-t border-slate-200 pt-5 text-xs leading-5 text-slate-500">
            Belum punya akses? Minta pemilik depot membuatkan akun. Pendaftaran mandiri
            tidak tersedia untuk umum.
          </p>
        </div>
      </main>
    </div>
  )
}
