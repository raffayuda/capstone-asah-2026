import {
  Camera,
  CheckCircle2,
  Droplets,
  FlaskConical,
  RefreshCw,
  ShieldAlert,
  SwitchCamera,
  Upload,
  Wrench,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { PageHeader } from '@/components/page-header'
import { AsyncBoundary, EmptyState } from '@/components/state-blocks'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints } from '@/lib/api'
import {
  ACCEPTED_PAYMENT_PROOF_TYPES,
  MAX_PAYMENT_PROOF_SIZE,
  WATER_FILTER_TYPES,
} from '@/lib/constants'
import { formatDateTime, formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

const RISK_META = {
  AMAN: { label: 'Aman', variant: 'success' },
  WASPADA: { label: 'Waspada', variant: 'warning' },
  PERLU_TINDAKAN: { label: 'Perlu tindakan', variant: 'destructive' },
}

function RiskBadge({ status }) {
  const meta = RISK_META[status] ?? { label: status, variant: 'neutral' }
  return <Badge variant={meta.variant}>{meta.label}</Badge>
}

function FilterTypeLabel(type) {
  return WATER_FILTER_TYPES.find((item) => item.value === type)?.label ?? type
}

export function KualitasAir() {
  const overview = useApiResource(
    ({ signal }) => api.get(endpoints.waterQualityOverview, { signal }),
    [],
  )

  const payload = overview.data?.data ?? null
  const filters = payload?.filters ?? []
  const primaryFilter = filters[0] ?? null
  const latestCheck = payload?.latestCheck ?? null
  const checks = payload?.checks ?? []

  const [form, setForm] = useState({
    filterId: '',
    ph: '',
    tdsPpm: '',
    turbidityNtu: '',
    notes: '',
  })
  const [photoFile, setPhotoFile] = useState(null)
  const [photoPreview, setPhotoPreview] = useState(null)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [facingMode, setFacingMode] = useState('environment')
  const [cameraError, setCameraError] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [servicingKey, setServicingKey] = useState(null)
  const [recentService, setRecentService] = useState(null)

  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const fileInputRef = useRef(null)

  const [selectedPhotoCheckId, setSelectedPhotoCheckId] = useState(null)

  const modalPhotoResource = useApiResource(
    ({ signal }) =>
      api.blob(`${endpoints.waterQualityChecks}/${selectedPhotoCheckId}/photo`, { signal }),
    [selectedPhotoCheckId],
    { enabled: Boolean(selectedPhotoCheckId) },
  )

  const [modalPhotoUrl, setModalPhotoUrl] = useState(null)

  useEffect(() => {
    const blob = modalPhotoResource.data
    if (!blob) return undefined
    const objectUrl = URL.createObjectURL(blob)
    const timer = setTimeout(() => setModalPhotoUrl(objectUrl), 0)
    return () => {
      clearTimeout(timer)
      URL.revokeObjectURL(objectUrl)
    }
  }, [modalPhotoResource.data])

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setCameraOpen(false)
  }, [])

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview)
    }
  }, [photoPreview])

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
        streamRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current
      videoRef.current.play().catch(() => {})
    }
  }, [cameraOpen])

  async function startCamera(nextFacing = facingMode) {
    setCameraError(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      const msg = 'Browser ini tidak mendukung akses kamera langsung. Gunakan tombol Pilih File.'
      setCameraError(msg)
      toast.error(msg)
      return
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing } },
        audio: false,
      })
      streamRef.current = stream
      setFacingMode(nextFacing)
      setCameraOpen(true)
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        videoRef.current.play().catch(() => {})
      }
    } catch {
      const msg = 'Izin kamera ditolak atau kamera tidak ditemukan pada perangkat ini.'
      setCameraError(msg)
      toast.error(msg)
      setCameraOpen(false)
    }
  }

  function handleCapturePhoto() {
    const video = videoRef.current
    if (!video || !video.videoWidth || !video.videoHeight) {
      toast.error('Kamera belum siap. Tunggu sebentar lalu coba jepret lagi.')
      return
    }

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          toast.error('Gagal mengambil gambar dari kamera.')
          return
        }
        const capturedFile = new File([blob], `sampel-air-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        })
        if (photoPreview) URL.revokeObjectURL(photoPreview)
        setPhotoFile(capturedFile)
        setPhotoPreview(URL.createObjectURL(capturedFile))
        if (fileInputRef.current) fileInputRef.current.value = ''
        stopCamera()
        toast.success('Foto sampel berhasil diambil dari kamera')
      },
      'image/jpeg',
      0.9,
    )
  }

  function clearSelectedPhoto() {
    if (photoPreview) URL.revokeObjectURL(photoPreview)
    setPhotoFile(null)
    setPhotoPreview(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  function handlePhotoChange(event) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!ACCEPTED_PAYMENT_PROOF_TYPES.includes(file.type)) {
      toast.error('Format foto harus JPEG, PNG, atau WebP.')
      event.target.value = ''
      return
    }
    if (file.size > MAX_PAYMENT_PROOF_SIZE) {
      toast.error('Ukuran foto maksimal 5 MB.')
      event.target.value = ''
      return
    }
    stopCamera()
    if (photoPreview) URL.revokeObjectURL(photoPreview)
    setPhotoFile(file)
    setPhotoPreview(URL.createObjectURL(file))
  }

  async function handleSubmitCheck(event) {
    event.preventDefault()

    if (!form.ph && !form.tdsPpm && !form.turbidityNtu && !photoFile) {
      toast.error('Isi minimal satu angka pengukuran (pH/TDS/kekeruhan) atau unggah foto.')
      return
    }

    const body = new FormData()
    const chosenFilterId = form.filterId || primaryFilter?.id
    if (chosenFilterId) body.append('filterId', chosenFilterId)
    if (form.ph !== '') body.append('ph', form.ph)
    if (form.tdsPpm !== '') body.append('tdsPpm', form.tdsPpm)
    if (form.turbidityNtu !== '') body.append('turbidityNtu', form.turbidityNtu)
    if (form.notes.trim()) body.append('notes', form.notes.trim())
    if (photoFile) body.append('photo', photoFile)

    setSubmitting(true)
    try {
      await api.upload(endpoints.waterQualityChecks, body)
      toast.success('Pemeriksaan kualitas air berhasil dicatat')
      setForm({ filterId: '', ph: '', tdsPpm: '', turbidityNtu: '', notes: '' })
      if (photoPreview) URL.revokeObjectURL(photoPreview)
      setPhotoFile(null)
      setPhotoPreview(null)
      overview.reload()
    } catch (error) {
      toast.error(error?.message || 'Gagal mencatat pemeriksaan')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleFilterService(filterId, action) {
    setServicingKey(`${filterId}:${action}`)
    try {
      const response = await api.post(`${endpoints.waterQualityFilters}/${filterId}/service`, {
        action,
      })
      const updated = response?.data
      setRecentService({
        filterId,
        action,
        at:
          (action === 'REPLACE' ? updated?.lastReplacedAt : updated?.lastBackwashAt) ||
          new Date().toISOString(),
      })
      toast.success(
        action === 'REPLACE'
          ? 'Penggantian filter dicatat — beban liter di-reset ke 0 L.'
          : 'Waktu backwash filter berhasil dicatat.',
      )
      await overview.reload()
    } catch (error) {
      toast.error(error?.message || 'Gagal memperbarui status filter')
    } finally {
      setServicingKey(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kualitas Air & Filter"
        description="Pemeriksaan pH, TDS, foto sampel/katrid filter (ML + Vision), serta pemantauan beban liter produksi filter."
        actions={
          <Button variant="outline" size="sm" onClick={overview.reload}>
            <RefreshCw aria-hidden="true" />
            Muat ulang
          </Button>
        }
      />

      <AsyncBoundary
        loading={overview.loading}
        error={overview.error}
        onRetry={overview.reload}
        loadingRows={4}
      >
        <div className="space-y-6">
          {/* Ringkasan status */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  Status Terakhir
                </p>
                <div className="mt-2 flex items-center gap-2">
                  {latestCheck ? (
                    <RiskBadge status={latestCheck.riskStatus} />
                  ) : (
                    <Badge variant="neutral">Belum ada cek</Badge>
                  )}
                </div>
                <p className="mt-2 text-[11px] text-slate-500">
                  {latestCheck ? formatDateTime(latestCheck.checkedAt) : 'Belum ada riwayat'}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  pH & TDS Terakhir
                </p>
                <p className="mt-1 font-mono text-lg font-bold text-slate-900">
                  {latestCheck?.ph !== null && latestCheck?.ph !== undefined
                    ? `pH ${latestCheck.ph}`
                    : 'pH —'}{' '}
                  ·{' '}
                  {latestCheck?.tdsPpm !== null && latestCheck?.tdsPpm !== undefined
                    ? `${formatNumber(latestCheck.tdsPpm)} ppm`
                    : 'TDS —'}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Standar ideal: pH 6,5–8,5 · TDS &lt; 200 ppm
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  Beban Filter Utama
                </p>
                <p className="mt-1 font-mono text-lg font-bold text-slate-900">
                  {primaryFilter
                    ? `${formatNumber(primaryFilter.litersUsed)} / ${formatNumber(primaryFilter.capacityLiters)} L`
                    : '—'}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {primaryFilter
                    ? `Terpakai ${primaryFilter.usagePercent}% sejak ganti terakhir`
                    : 'Belum ada filter'}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  Prediksi Servis Berikutnya
                </p>
                <p className="mt-1 text-lg font-bold text-slate-900">
                  {primaryFilter?.estimatedDaysRemaining !== null &&
                  primaryFilter?.estimatedDaysRemaining !== undefined
                    ? `±${primaryFilter.estimatedDaysRemaining} hari lagi`
                    : 'Menunggu data jual'}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Laju ~{formatNumber(payload?.dailyEstimatedLiters ?? 0)} L/hari dari transaksi
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Form input pemeriksaan */}
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <FlaskConical className="size-4 text-brand-600" aria-hidden="true" />
                  Catat Pemeriksaan Air
                </CardTitle>
                <CardDescription>
                  Masukkan hasil pH/TDS meter dan/atau unggah foto sampel air atau katrid filter.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmitCheck} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="wq-filter">Unit filter</Label>
                    <Select
                      value={form.filterId || primaryFilter?.id || ''}
                      onValueChange={(value) => setForm((prev) => ({ ...prev, filterId: value }))}
                    >
                      <SelectTrigger id="wq-filter">
                        <SelectValue placeholder="Pilih unit filter" />
                      </SelectTrigger>
                      <SelectContent>
                        {filters.map((f) => (
                          <SelectItem key={f.id} value={f.id}>
                            {f.name} ({FilterTypeLabel(f.filterType)})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="wq-ph">pH</Label>
                      <Input
                        id="wq-ph"
                        type="number"
                        step="0.1"
                        min="0"
                        max="14"
                        placeholder="7.2"
                        value={form.ph}
                        onChange={(e) => setForm((prev) => ({ ...prev, ph: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="wq-tds">TDS (ppm)</Label>
                      <Input
                        id="wq-tds"
                        type="number"
                        step="1"
                        min="0"
                        max="100000"
                        placeholder="45"
                        value={form.tdsPpm}
                        onChange={(e) => setForm((prev) => ({ ...prev, tdsPpm: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="wq-ntu">NTU (opsional)</Label>
                      <Input
                        id="wq-ntu"
                        type="number"
                        step="0.1"
                        min="0"
                        max="100"
                        placeholder="1.0"
                        value={form.turbidityNtu}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, turbidityNtu: e.target.value }))
                        }
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="wq-photo">Foto air / katrid filter (opsional)</Label>
                    <input
                      ref={fileInputRef}
                      id="wq-photo"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handlePhotoChange}
                      className="sr-only"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Upload className="size-3.5" aria-hidden="true" />
                        Pilih File
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => (cameraOpen ? stopCamera() : startCamera())}
                      >
                        <Camera className="size-3.5" aria-hidden="true" />
                        {cameraOpen ? 'Tutup Kamera' : 'Ambil Foto Kamera'}
                      </Button>
                    </div>

                    {cameraError ? (
                      <p className="text-[11.5px] text-red-600">{cameraError}</p>
                    ) : null}

                    {cameraOpen ? (
                      <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-950 p-2">
                        <video
                          ref={videoRef}
                          autoPlay
                          playsInline
                          muted
                          className="max-h-56 w-full rounded object-cover"
                        />
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            onClick={handleCapturePhoto}
                            className="flex-1"
                          >
                            <Camera className="size-3.5" aria-hidden="true" />
                            Jepret Foto
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              startCamera(facingMode === 'environment' ? 'user' : 'environment')
                            }
                            aria-label="Ganti kamera depan/belakang"
                          >
                            <SwitchCamera className="size-3.5" aria-hidden="true" />
                          </Button>
                          <Button type="button" size="sm" variant="ghost" onClick={stopCamera}>
                            Batal
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {photoPreview ? (
                      <div className="relative mt-2 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-2">
                        <img
                          src={photoPreview}
                          alt="Pratinjau sampel air"
                          className="max-h-40 w-full rounded object-contain"
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={clearSelectedPhoto}
                          className="mt-2 w-full"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                          Hapus Foto ({photoFile?.name || 'terpilih'})
                        </Button>
                      </div>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="wq-notes">Catatan petugas</Label>
                    <Textarea
                      id="wq-notes"
                      rows={2}
                      placeholder="Misalnya: cek pagi sebelum pengisian galon"
                      value={form.notes}
                      onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                    />
                  </div>

                  <Button type="submit" loading={submitting} className="w-full">
                    Analisis & Simpan Pemeriksaan
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Rekomendasi terakhir & status unit filter */}
            <div className="space-y-6 lg:col-span-7">
              {latestCheck ? (
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between gap-3">
                      <CardTitle className="flex items-center gap-2 text-base">
                        {latestCheck.riskStatus === 'AMAN' ? (
                          <CheckCircle2 className="size-4 text-emerald-600" aria-hidden="true" />
                        ) : (
                          <ShieldAlert className="size-4 text-amber-600" aria-hidden="true" />
                        )}
                        Hasil Analisis Pemeriksaan Terakhir
                      </CardTitle>
                      <RiskBadge status={latestCheck.riskStatus} />
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-700">
                      <strong>Rekomendasi:</strong> {latestCheck.recommendedAction}
                    </p>
                    {Array.isArray(latestCheck.reasons) && latestCheck.reasons.length ? (
                      <ul className="list-disc space-y-1 pl-5 text-xs text-slate-600">
                        {latestCheck.reasons.map((reason, idx) => (
                          <li key={idx}>{reason}</li>
                        ))}
                      </ul>
                    ) : null}
                    {latestCheck.visualLabel || latestCheck.visualNotes ? (
                      <div
                        className={
                          latestCheck.visualLabel === 'BUKAN_SAMPEL' ||
                          latestCheck.visualLabel === 'UNCERTAIN' ||
                          latestCheck.visualLabel === 'DIRTY'
                            ? 'rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900'
                            : 'rounded-lg border border-sky-200 bg-sky-50/60 p-3 text-xs text-sky-900'
                        }
                      >
                        <p className="font-semibold">
                          Inspeksi Visual Foto:{' '}
                          {latestCheck.visualLabel === 'BUKAN_SAMPEL'
                            ? 'Bukan Sampel Air / Filter'
                            : latestCheck.visualLabel === 'UNCERTAIN'
                              ? 'Kurang Yakin (Perlu Foto Ulang)'
                              : latestCheck.visualLabel === 'DIRTY'
                                ? 'Terindikasi Keruh/Kotor'
                                : 'Jernih'}
                          {latestCheck.visualConfidence !== null &&
                          latestCheck.visualConfidence !== undefined
                            ? ` (${Math.round(latestCheck.visualConfidence * 100)}%)`
                            : ''}
                        </p>
                        {latestCheck.visualNotes ? (
                          <p className="mt-1 opacity-90">{latestCheck.visualNotes}</p>
                        ) : null}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              ) : null}

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Droplets className="size-4 text-brand-600" aria-hidden="true" />
                    Unit Filter Depot
                  </CardTitle>
                  <CardDescription>
                    Beban liter dihitung otomatis dari transaksi selesai sejak filter terakhir diganti.
                    Backwash mencatat waktu bilas rutin; Ganti Filter mereset beban kembali ke 0 L.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {filters.map((filter) => {
                    const isBusyFilter = servicingKey?.startsWith(`${filter.id}:`)
                    const justServiced = recentService?.filterId === filter.id ? recentService : null
                    return (
                      <div
                        key={filter.id}
                        className="space-y-2.5 rounded-xl border border-slate-200 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-slate-900">{filter.name}</p>
                            <p className="text-xs text-slate-500">
                              {FilterTypeLabel(filter.filterType)} · Kapasitas{' '}
                              {formatNumber(filter.capacityLiters)} L
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isBusyFilter}
                              loading={servicingKey === `${filter.id}:BACKWASH`}
                              onClick={() => handleFilterService(filter.id, 'BACKWASH')}
                            >
                              <Wrench className="size-3.5" aria-hidden="true" />
                              Backwash
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isBusyFilter}
                              loading={servicingKey === `${filter.id}:REPLACE`}
                              onClick={() => handleFilterService(filter.id, 'REPLACE')}
                            >
                              <RefreshCw className="size-3.5" aria-hidden="true" />
                              Ganti Filter
                            </Button>
                          </div>
                        </div>

                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={cn(
                              'h-full rounded-full transition-all',
                              filter.usagePercent >= 95
                                ? 'bg-red-500'
                                : filter.usagePercent >= 80
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500',
                            )}
                            style={{ width: `${Math.min(100, filter.usagePercent)}%` }}
                          />
                        </div>

                        <div className="flex flex-wrap justify-between gap-2 text-[11px] text-slate-500">
                          <span>
                            Terpakai: {formatNumber(filter.litersUsed)} L ({filter.usagePercent}%)
                          </span>
                          <span>
                            Sisa: {formatNumber(filter.remainingLiters)} L
                            {filter.estimatedDaysRemaining !== null
                              ? ` (±${filter.estimatedDaysRemaining} hari)`
                              : ''}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                          <div className="flex flex-wrap gap-x-4 gap-y-1">
                            <span>
                              Terakhir backwash:{' '}
                              <strong className="font-medium text-slate-900">
                                {filter.lastBackwashAt ? formatDateTime(filter.lastBackwashAt) : 'Belum pernah'}
                              </strong>
                            </span>
                            <span>
                              Terakhir diganti:{' '}
                              <strong className="font-medium text-slate-900">
                                {filter.lastReplacedAt ? formatDateTime(filter.lastReplacedAt) : '-'}
                              </strong>
                            </span>
                          </div>
                          {justServiced ? (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                              <CheckCircle2 className="size-3.5" aria-hidden="true" />
                              {justServiced.action === 'REPLACE'
                                ? 'Filter diganti (0 L)'
                                : 'Backwash tercatat'}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    )
                  })}
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Tabel riwayat */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Riwayat Pemeriksaan Kualitas Air</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {checks.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={FlaskConical}
                    title="Belum ada pemeriksaan"
                    description="Catat pemeriksaan pertama Anda menggunakan formulir di atas."
                  />
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Waktu</TableHead>
                      <TableHead>Filter</TableHead>
                      <TableHead>pH</TableHead>
                      <TableHead>TDS</TableHead>
                      <TableHead>Visual Foto</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Petugas</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {checks.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="text-xs text-slate-600">
                          {formatDateTime(row.checkedAt)}
                        </TableCell>
                        <TableCell className="text-xs font-medium text-slate-800">
                          {row.filter?.name || '—'}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {row.ph !== null && row.ph !== undefined ? row.ph : '—'}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {row.tdsPpm !== null && row.tdsPpm !== undefined
                            ? `${formatNumber(row.tdsPpm)} ppm`
                            : '—'}
                        </TableCell>
                        <TableCell>
                          {row.photoStorageKey ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setSelectedPhotoCheckId(row.id)}
                            >
                              <Camera className="size-3.5" aria-hidden="true" />
                              {row.visualLabel === 'DIRTY'
                                ? 'Keruh'
                                : row.visualLabel === 'BUKAN_SAMPEL'
                                  ? 'Bukan Sampel'
                                  : row.visualLabel === 'UNCERTAIN'
                                    ? 'Ragu'
                                    : 'Lihat Foto'}
                            </Button>
                          ) : (
                            <span className="text-xs text-slate-400">Tanpa foto</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <RiskBadge status={row.riskStatus} />
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">
                          {row.checkedBy?.name || '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      </AsyncBoundary>

      <Dialog
        open={Boolean(selectedPhotoCheckId)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedPhotoCheckId(null)
            setModalPhotoUrl(null)
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Foto Sampel Air / Filter</DialogTitle>
            <DialogDescription>Lampiran foto hasil pemeriksaan petugas.</DialogDescription>
          </DialogHeader>
          {modalPhotoResource.loading ? (
            <p className="py-8 text-center text-sm text-slate-500">Memuat foto...</p>
          ) : modalPhotoUrl ? (
            <img
              src={modalPhotoUrl}
              alt="Foto pemeriksaan air"
              className="max-h-96 w-full rounded-lg border border-slate-200 object-contain"
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
