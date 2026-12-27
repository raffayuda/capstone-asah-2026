import {
  Bot,
  BrainCircuit,
  CalendarDays,
  CheckCircle2,
  Droplets,
  FileDown,
  MessageCircle,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'

import { PageHeader } from '@/components/page-header'
import { AsyncBoundary, EmptyState } from '@/components/state-blocks'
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
import { Input } from '@/components/ui/input'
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints } from '@/lib/api'
import { REPORT_PRESETS } from '@/lib/constants'
import { formatDate, formatDateTime, formatNumber, formatRupiah, toInputDate } from '@/lib/format'

function shiftDateKey(dateKey, offsetDays) {
  const [year, month, day] = dateKey.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  date.setUTCDate(date.getUTCDate() + offsetDays)
  return date.toISOString().slice(0, 10)
}

function jakartaDate(offsetDays = 0) {
  const today = toInputDate(new Date())
  return offsetDays === 0 ? today : shiftDateKey(today, offsetDays)
}

function firstDayOfMonth() {
  return `${jakartaDate(0).slice(0, 7)}-01`
}

function clampAllRange(availableRange) {
  if (!availableRange?.earliestDate || !availableRange?.latestDate) return null
  const minAllowedFrom = shiftDateKey(availableRange.latestDate, -365)
  const from =
    availableRange.earliestDate < minAllowedFrom
      ? minAllowedFrom
      : availableRange.earliestDate
  return { from, to: availableRange.latestDate }
}

const presetRanges = {
  today: () => ({ from: jakartaDate(0), to: jakartaDate(0) }),
  '7days': () => ({ from: jakartaDate(-6), to: jakartaDate(0) }),
  '30days': () => ({ from: jakartaDate(-29), to: jakartaDate(0) }),
  month: () => ({ from: firstDayOfMonth(), to: jakartaDate(0) }),
}

function SummaryBox({ label, value, tone = 'text-slate-900', note = null }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
        {label}
      </p>
      <p className={`mt-1 text-xl font-bold ${tone}`}>{value}</p>
      {note ? <p className="mt-1 text-[11px] text-slate-500">{note}</p> : null}
    </div>
  )
}

function AiInsightsView() {
  const insightsResource = useApiResource(
    ({ signal }) => api.get(endpoints.reportsAiInsights, { signal }),
    [],
  )

  const payload = insightsResource.data?.data ?? null
  // Nama field harus sama dengan respons backend: intentIntelligence,
  // demandForecasting, repurchaseRadar.
  const aiIntent = payload?.intentIntelligence ?? null
  const demand = payload?.demandForecasting ?? null
  const radar = payload?.repurchaseRadar ?? []

  return (
    <AsyncBoundary
      loading={insightsResource.loading}
      error={insightsResource.error}
      onRetry={insightsResource.reload}
      loadingRows={4}
    >
      <div className="space-y-6">
        {/* Banner Arsitektur AI & DS */}
        <div className="rounded-xl border border-brand-200 bg-gradient-to-r from-brand-50 via-white to-sky-50 p-5 shadow-xs">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white shadow-xs">
                <BrainCircuit className="size-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Pusat Intelijensi AI & Data Science Depot
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Integrasi Model NLP Klasifikasi Pesan (FastAPI Microservice), Prediksi Permintaan Stok Galon Esok Hari, dan Radar Retensi Siklus Konsumsi Pelanggan.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <Button asChild size="sm">
                <Link to="/dashboard/analitik-ml">Buka Dasbor ML (Streamlit)</Link>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={insightsResource.reload}
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                Segarkan Data
              </Button>
            </div>
          </div>
        </div>

        {/* 1. Demand Forecasting (Data Science) */}
        {demand ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="size-5 text-brand-600" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-bold tracking-wide text-slate-900 uppercase">
                  1. Peramalan Permintaan Stok (Demand Forecasting)
                </h3>
                <p className="text-xs text-slate-500">
                  Model prediksi: rata-rata bergerak 7 hari aktif terakhir + faktor hari (akhir pekan ×1,2; hari kerja ×1,02) dari transaksi selesai 30 hari terakhir.
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <SummaryBox
                label="Proyeksi Esok Hari"
                value={`${formatNumber(demand.estimatedTomorrow)} Galon`}
                tone="text-brand-600"
                note={`Untuk tanggal ${formatDate(demand.forecastDate)}`}
              />
              <SummaryBox
                label="Buffer Stok Aman (+15%)"
                value={`${formatNumber(demand.recommendedBufferStock)} Galon`}
                tone="text-emerald-600"
                note="Target isi ulang pagi hari"
              />
              <SummaryBox
                label="Kebutuhan Air Baku"
                value={`${formatNumber(demand.estimatedWaterLiters)} Liter`}
                tone="text-sky-600"
                note="Standar 19 Liter per galon"
              />
              <SummaryBox
                label="Baseline Rata-rata 30 Hari"
                value={`${formatNumber(demand.baselineDailyAverage)} Galon/hari`}
                tone="text-slate-800"
                note={`Moving avg 7 hari: ${demand.recentWeeklyAverage} galon`}
              />
            </div>

            <Card className="border-brand-100 bg-brand-50/40">
              <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <Droplets className="mt-0.5 size-5 shrink-0 text-brand-600" aria-hidden="true" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900 text-xs">
                        Rekomendasi Operasional Depot
                      </span>
                      <Badge variant={demand.isWeekendForecast ? 'warning' : 'info'}>
                        {demand.isWeekendForecast ? 'Faktor Akhir Pekan (+20%)' : 'Hari Kerja Stabil'}
                      </Badge>
                      <span className="text-[11px] text-slate-500">
                        {demand.confidenceLevel}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-700 leading-relaxed">
                      {demand.recommendationText}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        ) : null}

        {/* 2. Customer Repurchase Radar */}
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Users className="size-5 text-brand-600" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-bold tracking-wide text-slate-900 uppercase">
                2. Radar Siklus Habis Air Pelanggan (Repurchase Radar)
              </h3>
              <p className="text-xs text-slate-500">
                Memprediksi pelanggan yang persediaan galonnya telah habis berdasarkan kuantitas pesanan terakhir dan laju konsumsi.
              </p>
            </div>
          </div>

          <Card>
            <CardHeader className="py-4">
              <CardTitle className="text-sm">Daftar Pelanggan Siap Follow-Up</CardTitle>
              <CardDescription className="text-xs">
                Klik tombol WhatsApp untuk mengirim konfirmasi pemesanan proaktif dengan pesan rekomendasi otomatis.
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0 pb-0">
              {radar.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title="Belum ada riwayat pesanan pelanggan"
                    description="Radar akan aktif otomatis seiring bertambahnya pesanan pelanggan."
                  />
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Pelanggan</TableHead>
                      <TableHead className="text-center">Pesanan Terakhir</TableHead>
                      <TableHead className="text-center">Jumlah Galon</TableHead>
                      <TableHead className="text-center">Status Estimasi</TableHead>
                      <TableHead className="text-right">Aksi Cepat</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {radar.map((item) => {
                      const waUrl = `https://wa.me/${String(item.phone).replace(/\D/g, '').replace(/^0/, '62')}?text=${encodeURIComponent(item.suggestedMessage)}`
                      const badgeVariant =
                        item.status === 'SUDAH_WAKTUNYA'
                          ? 'destructive'
                          : item.status === 'MENDEKATI'
                            ? 'warning'
                            : 'success'

                      return (
                        <TableRow key={item.customerId}>
                          <TableCell>
                            <p className="font-semibold text-slate-900">{item.name}</p>
                            <p className="text-xs text-slate-500">{item.phone}</p>
                          </TableCell>
                          <TableCell className="text-center text-xs text-slate-600">
                            {formatDate(item.lastOrderDate)}
                            <p className="text-[10.5px] text-slate-400">
                              ({item.daysSinceLastOrder} hari lalu)
                            </p>
                          </TableCell>
                          <TableCell className="text-center font-medium text-slate-700">
                            {item.lastQuantity} Galon
                          </TableCell>
                          <TableCell className="text-center">
                            <Badge variant={badgeVariant}>
                              {item.statusLabel}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <Button asChild size="sm" variant="outline" className="h-8 gap-1.5 text-xs">
                              <a href={waUrl} target="_blank" rel="noreferrer">
                                <MessageCircle className="size-3 text-emerald-600" aria-hidden="true" />
                                Ingatkan WA
                              </a>
                            </Button>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>

        {/* 3. AI Intent Intelligence (Gen AI Model Pipeline) */}
        {aiIntent ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Bot className="size-5 text-brand-600" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-bold tracking-wide text-slate-900 uppercase">
                  3. Pipeline Klasifikasi & Routing Pesan AI
                </h3>
                <p className="text-xs text-slate-500">
                  Model Klasifikasi Bahasa In-house (FastAPI Python) yang memilah maksud pelanggan dan mengotomasi routing alur kerja.
                </p>
              </div>
            </div>

            {/* Model Info Card */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <SummaryBox
                label="Model Klasifikasi"
                value="TF-IDF + LogReg"
                tone="text-brand-700"
                note={
                  aiIntent.modelInfo.classifierConfigured
                    ? 'Layanan FastAPI aktif'
                    : 'Layanan FastAPI tidak aktif (label dari aturan kata kunci)'
                }
              />
              <SummaryBox
                label="Total Pesan Masuk"
                value={`${formatNumber(aiIntent.modelInfo.totalEvaluated)} Pesan`}
                tone="text-slate-800"
                note="Dihitung dari riwayat pesan WhatsApp"
              />
              <SummaryBox
                label="Rata-rata Tingkat Keyakinan"
                value={
                  aiIntent.modelInfo.hasModelData
                    ? `${(aiIntent.modelInfo.averageConfidence * 100).toFixed(1)}%`
                    : '—'
                }
                tone="text-emerald-600"
                note={
                  aiIntent.modelInfo.hasModelData
                    ? `Dari ${formatNumber(aiIntent.modelInfo.modelProcessedCount)} pesan yang dinilai model`
                    : 'Belum ada pesan yang dinilai model'
                }
              />
              <SummaryBox
                label="Pesanan Auto-Draft"
                value={`${formatNumber(aiIntent.modelInfo.autoDraftOrdersCount)} Draft`}
                tone="text-sky-600"
                note="Dibuat langsung dari intent 'pemesanan'"
              />
            </div>

            {/* Distribusi Intent */}
            <Card>
              <CardHeader className="py-4">
                <CardTitle className="text-sm">Distribusi Kategori Maksud Pelanggan (Intent Breakdown)</CardTitle>
                <CardDescription className="text-xs">
                  Routing otomatis yang dieksekusi sistem berdasarkan hasil klasifikasi pesan pelanggan.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {aiIntent.distribution.map((item) => (
                    <div
                      key={item.intent}
                      className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-xs text-slate-800">
                          {item.label}
                        </span>
                        <Badge variant="secondary">
                          {item.count} ({item.percentage}%)
                        </Badge>
                      </div>
                      <p className="text-[11px] text-slate-500 leading-tight">
                        {item.description}
                      </p>
                      <div className="pt-1 border-t border-slate-200/60">
                        <p className="text-[10.5px] font-medium text-brand-700 flex items-center gap-1">
                          <Sparkles className="size-2.5" aria-hidden="true" />
                          Aksi: {item.routingAction}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Pesan Terbaru yang Diklasifikasikan */}
            {aiIntent.recentClassifications?.length ? (
              <Card>
                <CardHeader className="py-4">
                  <CardTitle className="text-sm">Riwayat Klasifikasi Pesan Terakhir</CardTitle>
                  <CardDescription className="text-xs">
                    Sampel pesan masuk WhatsApp dan label klasifikasi yang diberikan oleh model machine learning.
                  </CardDescription>
                </CardHeader>
                <CardContent className="px-0 pb-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Potongan Pesan Masuk</TableHead>
                        <TableHead className="text-center">Label Intent</TableHead>
                        <TableHead className="text-center">Confidence</TableHead>
                        <TableHead className="text-center">Otomasi Alur</TableHead>
                        <TableHead className="text-right">Waktu Masuk</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {aiIntent.recentClassifications.map((msg) => (
                        <TableRow key={msg.id}>
                          <TableCell className="font-mono text-xs text-slate-800 max-w-xs truncate">
                            &ldquo;{msg.textSnippet}&rdquo;
                          </TableCell>
                          <TableCell className="text-center">
                            <Badge variant="info">
                              {msg.label}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-center font-mono text-xs text-slate-600">
                            {msg.confidence ? `${msg.confidence}%` : 'Aturan'}
                          </TableCell>
                          <TableCell className="text-center text-xs">
                            {msg.isAutoOrder ? (
                              <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                                <CheckCircle2 className="size-3" aria-hidden="true" />
                                Draft Pesanan Dibuat
                              </span>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right text-xs text-slate-500 font-mono">
                            {formatDateTime(msg.createdAt)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            ) : null}
          </div>
        ) : null}
      </div>
    </AsyncBoundary>
  )
}

export function Laporan() {
  const [activeTab, setActiveTab] = useState('keuangan')
  const [preset, setPreset] = useState('month')
  const [range, setRange] = useState(() => presetRanges.month())
  const [applied, setApplied] = useState(() => presetRanges.month())
  const [exporting, setExporting] = useState(false)

  const report = useApiResource(
    ({ signal }) =>
      api.get(endpoints.reportsRange, {
        params: { from: applied.from, to: applied.to },
        signal,
      }),
    [applied.from, applied.to],
  )

  const data = report.data?.data ?? null
  const availableRange = data?.availableRange ?? null
  const dailyRows = useMemo(() => data?.daily ?? [], [data])
  const activeDailyRows = useMemo(
    () =>
      dailyRows.filter(
        (row) => (row.completedTransactions ?? 0) > 0 || (row.cancelledTransactions ?? 0) > 0,
      ),
    [dailyRows],
  )
  const [onlyActiveDays, setOnlyActiveDays] = useState(false)
  const canFilterActiveDays = dailyRows.length > 7 && activeDailyRows.length > 0
  const visibleDailyRows =
    onlyActiveDays && canFilterActiveDays ? activeDailyRows : dailyRows

  const totals = useMemo(
    () => ({
      transactions: dailyRows.reduce((sum, row) => sum + (row.completedTransactions ?? 0), 0),
      income: dailyRows.reduce((sum, row) => sum + (row.totalAmount ?? 0), 0),
      cash: dailyRows.reduce((sum, row) => sum + (row.cashTotal ?? 0), 0),
      nonCash: dailyRows.reduce((sum, row) => sum + (row.nonCashTotal ?? 0), 0),
      cancelled: dailyRows.reduce((sum, row) => sum + (row.cancelledTransactions ?? 0), 0),
    }),
    [dailyRows],
  )

  const isSelectedPeriodEmpty =
    Boolean(data) && totals.transactions === 0 && totals.cancelled === 0

  function applyQuickRange(nextPreset, nextRange) {
    setPreset(nextPreset)
    setRange(nextRange)
    setApplied(nextRange)
  }

  function handlePresetChange(value) {
    setPreset(value)
    if (value === 'all') {
      const next = clampAllRange(availableRange)
      if (next) {
        setRange(next)
        setApplied(next)
      }
      return
    }
    if (presetRanges[value]) {
      const next = presetRanges[value]()
      setRange(next)
      setApplied(next)
    }
  }

  function applyCustomRange(event) {
    event.preventDefault()
    if (!range.from || !range.to) return
    setPreset('custom')
    setApplied(range)
  }

  async function handleExport() {
    setExporting(true)
    try {
      await api.download(endpoints.reportsExport, {
        params: { from: applied.from, to: applied.to },
        filename: `laporan-depot-${applied.from}_${applied.to}.xlsx`,
      })
      toast.success('Laporan Excel berhasil diunduh.')
    } catch (error) {
      toast.error(error?.message || 'Gagal mengunduh laporan.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Laporan & Kecerdasan Depot"
        description="Rekap pemasukan keuangan berkala serta analisis prediktif berbasis machine learning & data science."
      />

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-2 max-w-md">
          <TabsTrigger value="keuangan" className="gap-2">
            <Wallet className="size-4" aria-hidden="true" />
            Rekap Keuangan
          </TabsTrigger>
          <TabsTrigger value="ai-insights" className="gap-2">
            <Sparkles className="size-4 text-brand-600" aria-hidden="true" />
            Kecerdasan AI & Prediksi
          </TabsTrigger>
        </TabsList>

        <TabsContent value="keuangan" className="space-y-6 mt-6">
          <Card>
            <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-end">
              <div className="w-full space-y-2 lg:w-64">
                <Label>Periode cepat</Label>
                <Select value={preset} onValueChange={handlePresetChange}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REPORT_PRESETS.map((item) => (
                      <SelectItem
                        key={item.value}
                        value={item.value}
                        disabled={item.value === 'all' && !availableRange?.latestDate}
                      >
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <form
                onSubmit={applyCustomRange}
                className="flex flex-1 flex-col gap-4 sm:flex-row sm:items-end"
              >
                <div className="space-y-2">
                  <Label htmlFor="from">Dari</Label>
                  <Input
                    id="from"
                    type="date"
                    value={range.from}
                    max={range.to}
                    onChange={(event) => setRange((current) => ({ ...current, from: event.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="to">Sampai</Label>
                  <Input
                    id="to"
                    type="date"
                    value={range.to}
                    min={range.from}
                    onChange={(event) => setRange((current) => ({ ...current, to: event.target.value }))}
                  />
                </div>
                <Button type="submit" variant="secondary">
                  <CalendarDays aria-hidden="true" />
                  Terapkan
                </Button>
              </form>

              <Button
                type="button"
                variant="outline"
                onClick={handleExport}
                loading={exporting}
              >
                <FileDown aria-hidden="true" />
                Ekspor Excel
              </Button>
            </CardContent>
          </Card>

          <Alert variant="info">
            <AlertDescription>
              Periode dihitung mengikuti zona waktu Asia/Jakarta. Transaksi berstatus
              dibatalkan tidak dihitung sebagai pemasukan.
            </AlertDescription>
          </Alert>

          <AsyncBoundary
            loading={report.loading}
            error={report.error}
            onRetry={report.reload}
            loadingRows={3}
          >
            {isSelectedPeriodEmpty && availableRange?.latestDate ? (
              <Alert variant="warning">
                <AlertDescription className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    Tidak ada transaksi pada rentang {formatDate(applied.from)} sampai{' '}
                    {formatDate(applied.to)}. Data tersedia dari{' '}
                    <strong>{formatDate(availableRange.earliestDate)}</strong> sampai{' '}
                    <strong>{formatDate(availableRange.latestDate)}</strong> (
                    {formatNumber(availableRange.totalTransactions)} transaksi).
                  </span>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        applyQuickRange('custom', {
                          from: shiftDateKey(availableRange.latestDate, -6),
                          to: availableRange.latestDate,
                        })
                      }
                    >
                      Lihat 7 hari data terakhir
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        const next = clampAllRange(availableRange)
                        if (next) applyQuickRange('all', next)
                      }}
                    >
                      Lihat semua data
                    </Button>
                  </div>
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <SummaryBox label="Transaksi selesai" value={formatNumber(totals.transactions)} />
              <SummaryBox
                label="Total pemasukan"
                value={formatRupiah(totals.income)}
                tone="text-emerald-600"
              />
              <SummaryBox label="Pemasukan tunai" value={formatRupiah(totals.cash)} />
              <SummaryBox label="Pemasukan non-tunai" value={formatRupiah(totals.nonCash)} />
              <SummaryBox
                label="Transaksi dibatalkan"
                value={formatNumber(totals.cancelled)}
                tone="text-red-600"
              />
              <SummaryBox
                label="Nilai belum diverifikasi"
                value={formatRupiah(data?.unverifiedTotal ?? 0)}
                tone="text-amber-600"
              />
            </div>

            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Wallet className="size-4 text-brand-600" aria-hidden="true" />
                    Rekap Harian
                  </CardTitle>
                  <CardDescription>
                    Rentang {formatDate(applied.from)} sampai {formatDate(applied.to)}
                  </CardDescription>
                </div>
                {canFilterActiveDays ? (
                  <Button
                    type="button"
                    size="sm"
                    variant={onlyActiveDays ? 'secondary' : 'outline'}
                    onClick={() => setOnlyActiveDays((current) => !current)}
                  >
                    {onlyActiveDays
                      ? `Menampilkan ${activeDailyRows.length} hari aktif`
                      : `Hanya hari ada transaksi (${activeDailyRows.length})`}
                  </Button>
                ) : null}
              </CardHeader>

              <CardContent className="px-0 pb-0">
                {visibleDailyRows.length === 0 ? (
                  <div className="p-5">
                    <EmptyState
                      title="Tidak ada transaksi pada periode ini"
                      description="Pilih rentang tanggal lain untuk melihat rekap."
                    />
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Tanggal</TableHead>
                        <TableHead className="text-center">Selesai</TableHead>
                        <TableHead className="text-center">Dibatalkan</TableHead>
                        <TableHead className="text-right">Tunai</TableHead>
                        <TableHead className="text-right">Non-Tunai</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visibleDailyRows.map((row) => (
                        <TableRow key={row.date}>
                          <TableCell className="font-medium text-slate-900">
                            {formatDate(row.date)}
                          </TableCell>
                          <TableCell className="text-center text-slate-600">
                            {formatNumber(row.completedTransactions)}
                          </TableCell>
                          <TableCell className="text-center text-slate-600">
                            {formatNumber(row.cancelledTransactions)}
                          </TableCell>
                          <TableCell className="text-right text-slate-600">
                            {formatRupiah(row.cashTotal)}
                          </TableCell>
                          <TableCell className="text-right text-slate-600">
                            {formatRupiah(row.nonCashTotal)}
                          </TableCell>
                          <TableCell className="text-right font-semibold text-slate-900">
                            {formatRupiah(row.totalAmount)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </AsyncBoundary>
        </TabsContent>

        <TabsContent value="ai-insights" className="mt-6">
          <AiInsightsView />
        </TabsContent>
      </Tabs>
    </div>
  )
}