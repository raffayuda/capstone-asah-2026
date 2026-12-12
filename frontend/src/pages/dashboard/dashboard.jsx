import {
  ArrowDownRight,
  ArrowUpRight,
  Ban,
  Banknote,
  CreditCard,
  Receipt,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { PageHeader } from '@/components/page-header'
import {
  PaymentMethodBadge,
  TransactionStatusBadge,
} from '@/components/status-badges'
import { AsyncBoundary, EmptyState } from '@/components/state-blocks'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { api, endpoints } from '@/lib/api'
import { useAuth } from '@/context/auth-context'
import { useApiResource } from '@/hooks/useApiResource'
import { formatDateTime, formatNumber, formatRupiah, toInputDate } from '@/lib/format'

function StatCard({ icon: Icon, label, value, hint, tone = 'brand' }) {
  const tones = {
    brand: 'bg-brand-50 text-brand-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-red-50 text-red-600',
  }

  return (
    <Card>
      <CardContent className="flex items-start gap-4 p-5">
        <span
          className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}
        >
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-sm text-slate-500">{label}</p>
          <p className="truncate text-xl font-bold text-slate-900">{value}</p>
          {hint && <p className="mt-0.5 text-xs text-slate-400">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  )
}

export function Dashboard() {
  const { user } = useAuth()
  const today = toInputDate()

  const summary = useApiResource(({ signal }) =>
    api.get(endpoints.reportsSummary, { params: { date: today }, signal }),
  )

  const recent = useApiResource(({ signal }) =>
    api.get(endpoints.transactions, {
      params: { page: 1, pageSize: 5, from: today, to: today },
      signal,
    }),
  )

  const orderSummary = useApiResource(({ signal }) =>
    api.get(endpoints.ordersSummary, { signal }),
  )

  const data = summary.data?.data ?? null
  const recentTransactions = recent.data?.data?.items ?? []
  const flaggedProofCount = orderSummary.data?.data?.flaggedProof ?? 0
  const waitingProofCount = orderSummary.data?.data?.waitingProof ?? 0

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Halo, ${user?.name || ''}`}
        description={`Ringkasan operasional depot untuk tanggal ${today} (WIB).`}
        actions={
          <Button asChild>
            <Link to="/dashboard/transaksi/baru">Catat Transaksi Baru</Link>
          </Button>
        }
      />

      {flaggedProofCount > 0 ? (
        <Alert variant="destructive">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <AlertTitle>
                Peringatan: {flaggedProofCount} bukti pembayaran tidak sesuai terdeteksi Vision AI
              </AlertTitle>
              <AlertDescription>
                Foto yang diunggah pelanggan terdeteksi bukan struk pembayaran atau nominalnya tidak cocok. Segera periksa antrean pesanan.
              </AlertDescription>
            </div>
            <Button asChild variant="outline" size="sm" className="shrink-0 bg-white">
              <Link to="/dashboard/pesanan">Periksa Pesanan</Link>
            </Button>
          </div>
        </Alert>
      ) : waitingProofCount > 0 ? (
        <Alert variant="warning">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <AlertTitle>
                {waitingProofCount} pesanan menunggu verifikasi bukti pembayaran
              </AlertTitle>
              <AlertDescription>
                Periksa bukti transfer atau QRIS yang masuk agar pesanan bisa segera diproses.
              </AlertDescription>
            </div>
            <Button asChild variant="outline" size="sm" className="shrink-0 bg-white">
              <Link to="/dashboard/pesanan">Buka Pesanan</Link>
            </Button>
          </div>
        </Alert>
      ) : null}

      <AsyncBoundary
        loading={summary.loading}
        error={summary.error}
        onRetry={summary.reload}
        loadingRows={2}
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard
            icon={Receipt}
            label="Transaksi hari ini"
            value={formatNumber(data?.totalTransactions ?? 0)}
            hint="Semua metode pembayaran"
          />
          <StatCard
            icon={ArrowUpRight}
            label="Transaksi selesai"
            value={formatNumber(data?.completedTransactions ?? 0)}
            tone="emerald"
            hint="Dihitung sebagai pemasukan"
          />
          <StatCard
            icon={Banknote}
            label="Pemasukan tunai"
            value={formatRupiah(data?.cashTotal ?? 0)}
            tone="emerald"
          />
          <StatCard
            icon={CreditCard}
            label="Pemasukan non-tunai"
            value={formatRupiah(data?.nonCashTotal ?? 0)}
            tone="brand"
            hint="Belum termasuk verifikasi manual"
          />
          <StatCard
            icon={ArrowDownRight}
            label="Belum diverifikasi"
            value={formatRupiah(data?.unverifiedTotal ?? 0)}
            tone="amber"
            hint="Nilai bukti pembayaran yang belum diperiksa"
          />
          <StatCard
            icon={Ban}
            label="Transaksi dibatalkan"
            value={formatNumber(data?.cancelledTransactions ?? 0)}
            tone="red"
            hint="Tidak dihitung sebagai pemasukan"
          />
        </div>
      </AsyncBoundary>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div>
            <CardTitle>Transaksi Terbaru</CardTitle>
            <CardDescription>
              Transaksi yang tercatat hari ini oleh Anda.
            </CardDescription>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/dashboard/transaksi">Lihat semua</Link>
          </Button>
        </CardHeader>

        <CardContent className="px-0 pb-0">
          <AsyncBoundary
            loading={recent.loading}
            error={recent.error}
            onRetry={recent.reload}
            isEmpty={recentTransactions.length === 0}
            loadingRows={3}
            emptyState={
              <div className="px-5 pb-5">
                <EmptyState
                  title="Belum ada transaksi hari ini"
                  description="Transaksi yang Anda catat hari ini akan tampil di sini."
                  action={
                    <Button asChild size="sm">
                      <Link to="/dashboard/transaksi/baru">Catat Transaksi</Link>
                    </Button>
                  }
                />
              </div>
            }
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nomor</TableHead>
                  <TableHead>Waktu</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead>Pembayaran</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentTransactions.map((transaction) => (
                  <TableRow key={transaction.id}>
                    <TableCell className="font-medium text-slate-900">
                      <Link
                        to={`/dashboard/transaksi/${transaction.id}`}
                        className="hover:text-brand-600 hover:underline"
                      >
                        {transaction.transactionNumber}
                      </Link>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-slate-500">
                      {formatDateTime(transaction.transactionAt)}
                    </TableCell>
                    <TableCell className="text-slate-500">
                      {transaction.items?.length ?? 0} item
                    </TableCell>
                    <TableCell>
                      <PaymentMethodBadge method={transaction.paymentMethod} />
                    </TableCell>
                    <TableCell>
                      <TransactionStatusBadge status={transaction.status} />
                    </TableCell>
                    <TableCell className="text-right font-semibold text-slate-900">
                      {formatRupiah(transaction.totalAmount)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </AsyncBoundary>
        </CardContent>
      </Card>
    </div>
  )
}