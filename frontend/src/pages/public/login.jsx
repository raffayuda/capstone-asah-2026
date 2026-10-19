import { zodResolver } from '@hookform/resolvers/zod'
import { Droplets } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { z } from 'zod'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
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

  return (
    <div className="flex min-h-svh flex-col bg-slate-50">
      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <Link to="/" className="mb-6 flex items-center justify-center gap-2">
            <span className="flex size-10 items-center justify-center rounded-xl bg-brand-600 text-white">
              <Droplets className="size-5" aria-hidden="true" />
            </span>
            <span className="leading-tight">
              <span className="block text-base font-bold text-slate-900">
                Tirta Mandiri
              </span>
              <span className="block text-xs text-slate-500">Depot Air Minum</span>
            </span>
          </Link>

          <Card>
            <CardHeader>
              <CardTitle>Login Petugas</CardTitle>
              <CardDescription>
                Masuk menggunakan akun internal depot. Pendaftaran akun tidak tersedia
                secara publik.
              </CardDescription>
            </CardHeader>

            <CardContent>
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
                {submitError && (
                  <Alert variant="destructive">
                    <AlertDescription>{submitError}</AlertDescription>
                  </Alert>
                )}

                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    autoComplete="email"
                    placeholder="Masukkan email akun internal"
                    aria-invalid={Boolean(errors.email)}
                    {...register('email')}
                  />
                  {errors.email && (
                    <p className="text-xs text-red-600">{errors.email.message}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="password">Kata Sandi</Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    placeholder="Masukkan kata sandi"
                    aria-invalid={Boolean(errors.password)}
                    {...register('password')}
                  />
                  {errors.password && (
                    <p className="text-xs text-red-600">{errors.password.message}</p>
                  )}
                </div>

                <Button type="submit" className="w-full" loading={isSubmitting}>
                  Masuk
                </Button>
              </form>
            </CardContent>
          </Card>

          <p className="mt-6 text-center text-sm text-slate-500">
            <Link to="/" className="font-medium text-brand-600 hover:underline">
              Kembali ke halaman publik
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}