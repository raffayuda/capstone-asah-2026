import { zodResolver } from '@hookform/resolvers/zod'
import { ImageUp, QrCode, RotateCcw, Save, Upload, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { PageHeader } from '@/components/page-header'
import { AsyncBoundary } from '@/components/state-blocks'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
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
import { api, endpoints, mediaUrl } from '@/lib/api'
import { useAuth } from '@/context/auth-context'
import { useApiResource } from '@/hooks/useApiResource'
import { OPENING_HOURS_DAYS } from '@/lib/constants'

const MAX_QRIS_BYTES = 2 * 1024 * 1024
const ACCEPTED_QRIS_TYPES = ['image/png', 'image/jpeg', 'image/webp']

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
  const [qrisMerchantName, setQrisMerchantName] = useState('RAFFA NAGOK')
  const [selectedQrisFile, setSelectedQrisFile] = useState(null)
  const [qrisPreviewUrl, setQrisPreviewUrl] = useState(null)
  const [qrisUploading, setQrisUploading] = useState(false)
  const [qrisResetting, setQrisResetting] = useState(false)
  const [qrisSavingName, setQrisSavingName] = useState(false)
  const [qrisImageBust, setQrisImageBust] = useState(null)
  const qrisFileInputRef = useRef(null)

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
    setQrisMerchantName(depot.qrisMerchantName ?? 'RAFFA NAGOK')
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

  useEffect(() => {
    return () => {
      if (qrisPreviewUrl) URL.revokeObjectURL(qrisPreviewUrl)
    }
  }, [qrisPreviewUrl])

  function clearSelectedQrisFile() {
    setSelectedQrisFile(null)
    setQrisPreviewUrl(null)
    if (qrisFileInputRef.current) {
      qrisFileInputRef.current.value = ''
    }
  }

  function handleQrisFileChange(event) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!ACCEPTED_QRIS_TYPES.includes(file.type)) {
      toast.error('Format gambar QRIS harus PNG, JPG, atau WebP.')
      event.target.value = ''
      return
    }
    if (file.size > MAX_QRIS_BYTES) {
      toast.error('Ukuran foto QRIS maksimal 2 MB.')
      event.target.value = ''
      return
    }
    setSelectedQrisFile(file)
    setQrisPreviewUrl(URL.createObjectURL(file))
  }

  async function handleUploadQris() {
    if (!selectedQrisFile || qrisUploading) return
    const formData = new FormData()
    formData.append('qris', selectedQrisFile)
    formData.append('qrisMerchantName', qrisMerchantName.trim())

    setQrisUploading(true)
    try {
      await api.upload(endpoints.depotProfileQris, formData)
      clearSelectedQrisFile()
      setQrisImageBust(Date.now())
      toast.success('Foto QRIS berhasil diperbarui')
      profile.reload()
    } catch (error) {
      toast.error(error.message)
    } finally {
      setQrisUploading(false)
    }
  }

  async function handleSaveMerchantName() {
    if (!depot?.name || qrisSavingName) return
    const trimmed = qrisMerchantName.trim()
    if (trimmed.length > 80) {
      toast.error('Nama pemilik QRIS (A/N) maksimal 80 karakter.')
      return
    }

    setQrisSavingName(true)
    try {
      await api.patch(endpoints.depotProfile, {
        name: depot.name,
        tagline: depot.tagline ?? null,
        description: depot.description ?? null,
        address: depot.address ?? null,
        phone: depot.phone ?? null,
        whatsapp: depot.whatsapp ?? null,
        email: depot.email ?? null,
        instagram: depot.instagram ?? null,
        openingHours: depot.openingHours ?? undefined,
        isPublishedOnWebsite: Boolean(depot.isPublishedOnWebsite),
        qrisMerchantName: trimmed || null,
      })
      toast.success('Nama pemilik QRIS (A/N) disimpan')
      profile.reload()
    } catch (error) {
      toast.error(error.message)
    } finally {
      setQrisSavingName(false)
    }
  }

  async function handleResetQris() {
    if (qrisResetting) return
    setQrisResetting(true)
    try {
      await api.delete(endpoints.depotProfileQris)
      clearSelectedQrisFile()
      setQrisImageBust(Date.now())
      toast.success('Foto QRIS dikembalikan ke default')
      profile.reload()
    } catch (error) {
      toast.error(error.message)
    } finally {
      setQrisResetting(false)
    }
  }

  const liveQrisVersion = qrisImageBust || depot?.qrisVersion || ''
  const liveQrisSrc =
    qrisPreviewUrl ||
    `${mediaUrl(endpoints.publicQris)}${liveQrisVersion ? `?v=${liveQrisVersion}` : ''}`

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

        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <QrCode className="size-4 text-accent-dark" aria-hidden="true" />
                Foto QRIS Pembayaran
              </CardTitle>
              <CardDescription>
                Foto barcode QRIS yang otomatis ditampilkan di halaman pesanan, Bot WhatsApp, Bot
                Telegram, serta menjadi acuan nama penerima Vision AI.
              </CardDescription>
            </div>
            <Badge variant={depot?.hasCustomQris ? 'info' : 'secondary'}>
              {depot?.hasCustomQris ? 'QRIS Kustom Aktif' : 'Default Sistem'}
            </Badge>
          </CardHeader>

          <CardContent>
            <div className="grid gap-6 md:grid-cols-[240px_1fr] md:items-start">
              <div className="flex flex-col items-center justify-center rounded-lg border border-line bg-white p-4">
                <img
                  src={liveQrisSrc}
                  alt={`Preview QRIS (A/N ${qrisMerchantName.trim() || 'RAFFA NAGOK'})`}
                  onError={(event) => {
                    if (qrisPreviewUrl || event.currentTarget.dataset.fallbackApplied) return
                    event.currentTarget.dataset.fallbackApplied = '1'
                    event.currentTarget.src = '/qris.png'
                  }}
                  className="max-h-[240px] w-full max-w-[200px] rounded object-contain"
                />
                <p className="mt-2.5 text-center text-xs font-bold text-ink">
                  A/N: {qrisMerchantName.trim() || 'RAFFA NAGOK'}
                </p>
                {selectedQrisFile && (
                  <p className="mt-1 text-center text-[11px] font-medium text-accent-dark">
                    Pratinjau foto baru (belum disimpan)
                  </p>
                )}
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="qrisMerchantName">Nama Pemilik / Merchant QRIS (A/N)</Label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      id="qrisMerchantName"
                      disabled={!isOwner || qrisUploading || qrisSavingName}
                      value={qrisMerchantName}
                      onChange={(event) => setQrisMerchantName(event.target.value)}
                      placeholder="Contoh: RAFFA NAGOK"
                      maxLength={80}
                    />
                    {isOwner && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleSaveMerchantName}
                        loading={qrisSavingName}
                        disabled={qrisUploading || Boolean(selectedQrisFile)}
                      >
                        <Save aria-hidden="true" />
                        Simpan A/N
                      </Button>
                    )}
                  </div>
                  <p className="text-xs text-muted">
                    Ditampilkan di bawah barcode QRIS dan dipakai asisten chat / OCR bukti transfer.
                  </p>
                </div>

                {isOwner ? (
                  <div className="space-y-3 rounded-lg border border-dashed border-line-strong bg-surface p-4">
                    <input
                      ref={qrisFileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleQrisFileChange}
                      className="hidden"
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant={selectedQrisFile ? 'outline' : 'default'}
                        onClick={() => qrisFileInputRef.current?.click()}
                        disabled={qrisUploading || qrisResetting}
                      >
                        <ImageUp aria-hidden="true" />
                        {selectedQrisFile ? 'Ganti Pilihan Foto' : 'Pilih Foto QRIS Baru'}
                      </Button>

                      {selectedQrisFile && (
                        <>
                          <Button
                            type="button"
                            onClick={handleUploadQris}
                            loading={qrisUploading}
                            disabled={qrisResetting}
                          >
                            <Upload aria-hidden="true" />
                            Unggah & Terapkan QRIS
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={clearSelectedQrisFile}
                            disabled={qrisUploading}
                          >
                            <X aria-hidden="true" />
                            Batal
                          </Button>
                        </>
                      )}

                      {!selectedQrisFile && depot?.hasCustomQris && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleResetQris}
                          loading={qrisResetting}
                          disabled={qrisUploading}
                        >
                          <RotateCcw aria-hidden="true" />
                          Reset Default
                        </Button>
                      )}
                    </div>

                    {selectedQrisFile ? (
                      <p className="text-xs text-ink-soft">
                        File terpilih: <span className="font-medium">{selectedQrisFile.name}</span> (
                        {(selectedQrisFile.size / 1024).toFixed(1)} KB)
                      </p>
                    ) : (
                      <p className="text-xs text-muted">
                        Format PNG, JPG, atau WebP (maksimal 2 MB). Perubahan disimpan di database
                        sehingga langsung berlaku di Vercel maupun lokal.
                      </p>
                    )}
                  </div>
                ) : (
                  <Alert variant="info">
                    <AlertDescription>
                      Hanya pemilik depot yang dapat mengganti foto QRIS.
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </AsyncBoundary>
    </div>
  )
}