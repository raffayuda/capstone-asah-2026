import { CalendarDays, FileDown, Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'

import { PageHeader } from '@/components/page-header'
import { AsyncBoundary, EmptyState } from '@/components/state-blocks'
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
import { api, endpoints } from '@/lib/api'
import { useApiResource } from '@/hooks/useApiResource'
import { REPORT_PRESETS } from '@/lib/constants'
import { formatDate, formatNumber, formatRupiah, toInputDate } from '@/lib/format'

function jakartaDate(offsetDays = 0) {
  const base = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000)
  return toInputDate(base)
}

function firstDayOfMonth() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
}

const presetRanges = {
  today: () => ({ from: jakartaDate(0), to: jakartaDate(0) }),
  '7days': () => ({ from: jakartaDate(-6), to: jakartaDate(0) }),
  month: () => ({ from: firstDayOfMonth(), to: jakartaDate(0) }),
}

function SummaryBox({ label, value, tone = 'text-slate-900' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
        {label}
      </p>
      <p className={`mt-1 text-lg font-bold ${tone}`}>{value}</p>
    </div>
  )
}

export function Laporan() {
  const [preset, setPreset] = useState('7days')
  const [range, setRange] = useState(presetRanges['7days']())
  const [applied, setApplied] = useState(presetRanges['7days']())

  const report = useApiResource(
    ({ signal }) =>
      api.get(endpoints.reportsRange, {
        params: { from: applied.from, to: applied.to },
        signal,
      }),
    [applied.from, applied.to],
  )

  const data = report.data?.data ?? null
  const dailyRows = useMemo(() => data?.daily ?? [], [data])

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

  function handlePresetChange(value) {
    setPreset(value)
    if (presetRanges[value]) {
      const next = presetRanges[value]()
      setRange(next)
      setApplied(next)
    }
  }

  function applyCustomRange(event) {
    event.preventDefault()
    if (!range.from || !range.to) return
    setApplied(range)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Laporan Pemasukan"
        description="Rekap harian dan mingguan dihitung dari data transaksi yang tercatat."
      />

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
                  <SelectItem key={item.value} value={item.value}>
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
            disabled
            title="Ekspor CSV akan diaktifkan pada tahap berikutnya"
          >
            <FileDown aria-hidden="true" />
            Ekspor CSV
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
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Wallet className="size-4 text-brand-600" aria-hidden="true" />
              Rekap Harian
            </CardTitle>
            <CardDescription>
              Rentang {formatDate(applied.from)} sampai {formatDate(applied.to)}
            </CardDescription>
          </CardHeader>

          <CardContent className="px-0 pb-0">
            {dailyRows.length === 0 ? (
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
                  {dailyRows.map((row) => (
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
    </div>
  )
}