import { zodResolver } from '@hookform/resolvers/zod'
import { Save } from 'lucide-react'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { PageHeader } from '@/components/page-header'
import { AsyncBoundary } from '@/components/state-blocks'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { api, endpoints } from '@/lib/api'
import { useAuth } from '@/context/auth-context'
import { useApiResource } from '@/hooks/useApiResource'
import { OPENING_HOURS_DAYS } from '@/lib/constants'

const schema = z.object({
  name: z.string().min(2, 'Nama depot minimal 2 karakter').max(120, 'Nama terlalu panjang'),
  tagline: z.string().max(160, 'Tagline terlalu panjang').optional(),
  description: z.string().max(1000, 'Deskripsi terlalu panjang').optional(),
  address: z.string().max(300, 'Alamat terlalu panjang').optional(),
  phone: z.string().max(40, 'Nomor telepon terlalu panjang').optional(),
  whatsapp: z.string().max(40, 'Nomor WhatsApp terlalu panjang').optional(),
  email: z
    .string()
    .max(120, 'Email terlalu panjang')
    .refine((value) => !value || z.string().email().safeParse(value).success, {
      message: 'Format email tidak valid',
    })
    .optional(),
  instagram: z.string().max(80, 'Akun media sosial terlalu panjang').optional(),
  // Jam operasional WAJIB ada di schema. Tanpa ini zodResolver membuang field
  // tersebut, sehingga nilainya tidak pernah ikut terkirim ke backend.
  openingHours: z.record(z.string(), z.string().max(120)).optional(),
  isPublishedOnWebsite: z.boolean(),
})

export function InformasiDepot() {
  const { isOwner } = useAuth()
  const profile = useApiResource(({ signal }) =>
    api.get(endpoints.depotProfile, { signal }),
  )
  const depot = profile.data?.data ?? null

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      tagline: '',
      description: '',
      address: '',
      phone: '',
      whatsapp: '',
      email: '',
      instagram: '',
      openingHours: {},
      isPublishedOnWebsite: true,
    },
  })

  const published = watch('isPublishedOnWebsite')

  useEffect(() => {
    if (!depot) return
    reset({
      name: depot.name ?? '',
      tagline: depot.tagline ?? '',
      description: depot.description ?? '',
      address: depot.address ?? '',
      phone: depot.phone ?? '',
      whatsapp: depot.whatsapp ?? '',
      email: depot.email ?? '',
      instagram: depot.instagram ?? '',
      openingHours: depot.openingHours ?? {},
      isPublishedOnWebsite: Boolean(depot.isPublishedOnWebsite),
    })
  }, [depot, reset])

  async function onSubmit(values) {
    const { openingHours, ...rest } = values

    const payload = Object.fromEntries(
      Object.entries(rest).map(([key, value]) => [
        key,
        typeof value === 'string' ? value.trim() || null : value,
      ]),
    )

    // Trim tiap hari dan buang yang kosong agar data publik tetap bersih.
    payload.openingHours = Object.fromEntries(
      Object.entries(openingHours ?? {})
        .map(([day, value]) => [day, typeof value === 'string' ? value.trim() : ''])
        .filter(([, value]) => value !== ''),
    )

    try {
      await api.patch(endpoints.depotProfile, payload)
      toast.success('Informasi depot disimpan')
      profile.reload()
    } catch (error) {
      toast.error(error.message)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Informasi Depot"
        description="Data yang tampil pada halaman publik pelanggan. Jangan isi dengan informasi yang belum dikonfirmasi."
      />

      <AsyncBoundary
        loading={profile.loading}
        error={profile.error}
        onRetry={profile.reload}
        loadingRows={3}
      >
        <form onSubmit={handleSubmit(onSubmit)} className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Profil Depot</CardTitle>
              <CardDescription>
                Nama, deskripsi, dan kontak yang dilihat pelanggan.
              </CardDescription>
            </CardHeader>

            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="name">Nama Depot</Label>
                <Input
                  id="name"
                  disabled={!isOwner}
                  aria-invalid={Boolean(errors.name)}
                  {...register('name')}
                />
                {errors.name && (
                  <p className="text-xs text-red-600">{errors.name.message}</p>
                )}
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="tagline">Tagline (opsional)</Label>
                <Input
                  id="tagline"
                  disabled={!isOwner}
                  placeholder="Kalimat singkat yang tampil di beranda"
                  aria-invalid={Boolean(errors.tagline)}
                  {...register('tagline')}
                />
                {errors.tagline && (
                  <p className="text-xs text-red-600">{errors.tagline.message}</p>
                )}
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="description">Deskripsi</Label>
                <Textarea
                  id="description"
                  disabled={!isOwner}
                  placeholder="Penjelasan singkat tentang depot"
                  aria-invalid={Boolean(errors.description)}
                  {...register('description')}
                />
                {errors.description && (
                  <p className="text-xs text-red-600">{errors.description.message}</p>
                )}
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="address">Alamat</Label>
                <Textarea
                  id="address"
                  disabled={!isOwner}
                  placeholder="Alamat lengkap depot"
                  aria-invalid={Boolean(errors.address)}
                  {...register('address')}
                />
                {errors.address && (
                  <p className="text-xs text-red-600">{errors.address.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="phone">Telepon</Label>
                <Input
                  id="phone"
                  disabled={!isOwner}
                  aria-invalid={Boolean(errors.phone)}
                  {...register('phone')}
                />
                {errors.phone && (
                  <p className="text-xs text-red-600">{errors.phone.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="whatsapp">WhatsApp</Label>
                <Input
                  id="whatsapp"
                  disabled={!isOwner}
                  aria-invalid={Boolean(errors.whatsapp)}
                  {...register('whatsapp')}
                />
                {errors.whatsapp && (
                  <p className="text-xs text-red-600">{errors.whatsapp.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  disabled={!isOwner}
                  aria-invalid={Boolean(errors.email)}
                  {...register('email')}
                />
                {errors.email && (
                  <p className="text-xs text-red-600">{errors.email.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="instagram">Media Sosial</Label>
                <Input
                  id="instagram"
                  disabled={!isOwner}
                  placeholder="Nama akun"
                  aria-invalid={Boolean(errors.instagram)}
                  {...register('instagram')}
                />
                {errors.instagram && (
                  <p className="text-xs text-red-600">{errors.instagram.message}</p>
                )}
              </div>
            </CardContent>
          </Card>

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Jam Operasional</CardTitle>
                <CardDescription>
                  Tulis jam buka dan tutup. Kosongkan bila belum ditentukan.
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-3">
                {OPENING_HOURS_DAYS.map((day) => (
                  <div key={day} className="space-y-1.5">
                    <Label htmlFor={`hours-${day}`}>{day}</Label>
                    <Input
                      id={`hours-${day}`}
                      disabled={!isOwner}
                      placeholder="Contoh: 07.00 - 20.00"
                      {...register(`openingHours.${day}`)}
                    />
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Publikasi</CardTitle>
                <CardDescription>
                  Tentukan apakah informasi ini tampil pada halaman pelanggan.
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <Label htmlFor="published" className="font-normal">
                    Tampilkan di halaman publik
                  </Label>
                  <Switch
                    id="published"
                    disabled={!isOwner}
                    checked={Boolean(published)}
                    onCheckedChange={(value) =>
                      setValue('isPublishedOnWebsite', value, { shouldDirty: true })
                    }
                  />
                </div>

                {!published && (
                  <Alert variant="warning">
                    <AlertDescription>
                      Informasi depot tidak akan tampil pada halaman publik.
                    </AlertDescription>
                  </Alert>
                )}

                {!isOwner && (
                  <Alert variant="info">
                    <AlertDescription>
                      Hanya pemilik depot yang dapat mengubah informasi ini.
                    </AlertDescription>
                  </Alert>
                )}

                {isOwner && (
                  <Button type="submit" className="w-full" loading={isSubmitting}>
                    <Save aria-hidden="true" />
                    Simpan Perubahan
                  </Button>
                )}
              </CardContent>
            </Card>
          </div>
        </form>
      </AsyncBoundary>
    </div>
  )
}