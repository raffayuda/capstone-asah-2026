import { zodResolver } from '@hookform/resolvers/zod'
import { motion } from 'framer-motion'
import { ArrowLeft, ArrowUpRight, Droplets, Eye, EyeOff, ShieldCheck } from 'lucide-react'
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

const facts = [
  ['Untuk', 'Pemilik dan petugas depot'],
  ['Mencatat', 'Transaksi, bukti bayar, laporan'],
  ['Akses', 'Sesi aman, cookie httpOnly'],
]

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
    <div className="min-h-[100dvh] bg-paper lg:grid lg:grid-cols-[1.02fr_1fr]">
      <aside className="relative overflow-hidden bg-ink px-5 pt-5 pb-24 text-white sm:px-8 lg:flex lg:flex-col lg:justify-between lg:px-12 lg:py-12">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-50"
          style={{
            backgroundImage:
              'repeating-linear-gradient(90deg, rgba(255,255,255,.055) 0 1px, transparent 1px 88px), repeating-linear-gradient(0deg, rgba(255,255,255,.04) 0 1px, transparent 1px 88px)',
          }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-16 size-64 rounded-full bg-accent/20 blur-3xl"
        />

        <div className="relative flex items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex h-9 items-center gap-2 border border-white/20 px-3 text-[12px] font-medium text-white/80 transition-colors hover:border-white/50 hover:text-white"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Beranda
          </Link>
          <span className="label-mono text-[8.5px] text-white/35 lg:hidden">
            Panel internal
          </span>
        </div>

        <div className="relative mt-8 lg:mt-0">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center border border-white/20">
              <Droplets
                className="size-5 text-accent-bright"
                strokeWidth={1.6}
                aria-hidden="true"
              />
            </span>
            <span className="leading-none lg:hidden">
              <span className="block font-display text-[15px] font-medium tracking-tight text-white">
                Tirta Mandiri
              </span>
              <span className="label-mono mt-1.5 block text-[8px] text-white/40">
                Depot air minum
              </span>
            </span>
          </div>

          <h1 className="mt-6 max-w-[16ch] font-display text-[30px] leading-[1.06] font-medium tracking-[-0.035em] text-white sm:text-[38px] lg:mt-6 lg:text-[clamp(2.5rem,3.6vw,3.5rem)]">
            Panel operasional depot.
          </h1>

          <p className="mt-3 max-w-[38ch] text-[13px] leading-6 text-white/55 lg:mt-5 lg:text-[13.5px] lg:leading-7 lg:text-white/65">
            Catat transaksi harian, periksa bukti pembayaran non-tunai, dan baca
            laporan pemasukan depot.
          </p>
        </div>

        <dl className="relative mt-10 hidden border-t border-white/15 lg:block">
          {facts.map(([label, value]) => (
            <div
              key={label}
              className="grid grid-cols-[110px_1fr] gap-4 border-b border-white/10 py-3"
            >
              <dt className="label-mono text-[9px] text-white/40">{label}</dt>
              <dd className="text-[12.5px] text-white/75">{value}</dd>
            </div>
          ))}
        </dl>
      </aside>

      <main className="relative -mt-14 px-4 pb-10 sm:px-6 sm:pb-12 lg:mt-0 lg:flex lg:items-center lg:justify-center lg:bg-paper lg:px-10 lg:py-14">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 0.8, 0.2, 1] }}
          className="mx-auto w-full max-w-[420px] border border-line bg-white p-5 shadow-[0_18px_50px_-32px_rgba(10,31,39,0.55)] sm:p-7 lg:max-w-[368px] lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none"
        >
          <p className="label-mono text-accent">Akses internal</p>
          <h2 className="mt-3 font-display text-[24px] leading-tight font-medium tracking-[-0.03em] text-ink sm:text-[28px] lg:text-[32px]">
            Masuk ke panel depot
          </h2>
          <p className="mt-2 text-[12.5px] leading-6 text-muted sm:text-[13px]">
            Gunakan akun internal yang dibuat oleh pemilik depot.
          </p>

          <form
            onSubmit={handleSubmit(onSubmit)}
            className="mt-6 space-y-5 sm:mt-7"
            noValidate
          >
            {submitError ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{submitError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder="nama@depot.example"
                className="h-11 text-[14px] sm:h-10 sm:text-[13.5px]"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'email-error' : undefined}
                {...register('email')}
              />
              {errors.email ? (
                <p id="email-error" className="text-[11.5px] font-medium text-red-700">
                  {errors.email.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Kata sandi</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="h-11 pr-12 text-[14px] sm:h-10 sm:text-[13.5px]"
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
                  className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-muted transition-colors hover:text-ink focus-visible:outline-none"
                  aria-label={
                    showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'
                  }
                  aria-pressed={showPassword}
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              {errors.password ? (
                <p id="password-error" className="text-[11.5px] font-medium text-red-700">
                  {errors.password.message}
                </p>
              ) : null}

              {capsLockOn ? (
                <p className="text-[11.5px] text-amber-700" role="status">
                  Caps Lock sedang aktif.
                </p>
              ) : null}
            </div>

            <Button
              type="submit"
              size="lg"
              className="mt-1 w-full"
              loading={isSubmitting}
            >
              Masuk
            </Button>
          </form>

          <div className="mt-6 border-t border-line pt-4">
            <p className="flex items-start gap-2 text-[11.5px] leading-5 text-muted">
              <ShieldCheck
                className="mt-px size-3.5 shrink-0 text-line-strong"
                strokeWidth={1.6}
                aria-hidden="true"
              />
              Belum punya akses? Minta pemilik depot membuatkan akun. Pendaftaran
              mandiri tidak tersedia untuk umum.
            </p>
            <Link
              to="/tentang-kami"
              className="mt-3 inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink transition-colors hover:text-accent"
            >
              Butuh bantuan? Hubungi depot
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        </motion.div>
      </main>
    </div>
  )
}
