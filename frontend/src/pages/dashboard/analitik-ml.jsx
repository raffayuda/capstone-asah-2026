import { BarChart3, ExternalLink, RefreshCw } from 'lucide-react'
import { useState } from 'react'

import { PageHeader } from '@/components/page-header'
import { AsyncBoundary } from '@/components/state-blocks'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints } from '@/lib/api'

const DEFAULT_STREAMLIT_URL =
  'https://tirta-mandiri-capstone-app-mhcmxteh7hpcbt6ev7fy6p.streamlit.app'

const STREAMLIT_URL = (
  import.meta.env.VITE_STREAMLIT_DASHBOARD_URL || DEFAULT_STREAMLIT_URL
).replace(/\/$/, '')

function pct(val) {
  return typeof val === 'number' ? `${(val * 100).toFixed(1)}%` : '—'
}

export function AnalitikMl() {
  const [embedKey, setEmbedKey] = useState(0)
  const overview = useApiResource(({ signal }) =>
    api.get(endpoints.mlOverview, { signal }),
  )

  const payload = overview.data?.data ?? null
  const intent = payload?.intent ?? null
  const depot = payload?.depot ?? null
  const deliv = depot?.delivery_eta ?? null
  const waterTab = depot?.water_tabular ?? null
  const waterImg = depot?.water_image ?? null
  const cross = waterImg?.cross_dataset_metrics ?? null

  const embedUrl = `${STREAMLIT_URL}/?embed=true`

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analitik & Dasbor ML"
        description="Pemantauan performa 4 model Machine Learning aktif dan dashboard evaluasi interaktif Streamlit Cloud."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                overview.reload()
                setEmbedKey((k) => k + 1)
              }}
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Muat Ulang
            </Button>
            <Button asChild size="sm">
              <a href={STREAMLIT_URL} target="_blank" rel="noreferrer">
                Buka Tab Baru
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
            </Button>
          </div>
        }
      />

      <AsyncBoundary
        loading={overview.loading}
        error={overview.error}
        onRetry={overview.reload}
        loadingRows={2}
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>1 · Intent Chatbot (NLP)</CardDescription>
              <CardTitle className="text-xl">
                {intent?.test_metrics?.macro_f1
                  ? `${pct(intent.test_metrics.macro_f1)} F1`
                  : 'TF-IDF + LogReg'}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted">
              {intent?.algorithm || 'TF-IDF + Logistic Regression (6 intent)'}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>2 · Delivery ETA</CardDescription>
              <CardTitle className="text-xl">
                {deliv?.metrics?.mae != null
                  ? `MAE ${Number(deliv.metrics.mae).toFixed(2)} mnt`
                  : 'Ridge Regression'}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted">
              {deliv?.metrics?.r2 != null
                ? `R² ${Number(deliv.metrics.r2).toFixed(3)} · ${deliv.rows} riwayat antar`
                : 'Prakiraan menit pengantaran'}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>3 · Water Tabular</CardDescription>
              <CardTitle className="text-xl">
                {waterTab?.metrics?.roc_auc != null
                  ? `AUC ${pct(waterTab.metrics.roc_auc)}`
                  : 'Extra Trees'}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted">
              {waterTab?.metrics?.accuracy != null
                ? `Acc ${pct(waterTab.metrics.accuracy)} · ${waterTab.rows} sampel air`
                : 'Evaluasi potabilitas pH & TDS'}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>4 · Water Vision (ONNX)</CardDescription>
              <CardTitle className="text-xl">
                {cross?.mean_macro_f1 != null
                  ? `${pct(cross.mean_macro_f1)} Cross-F1`
                  : waterImg?.metrics?.accuracy != null
                    ? `${pct(waterImg.metrics.accuracy)} Acc`
                    : 'MobileNetV3 + LogReg'}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted">
              {cross?.mean_roc_auc != null
                ? `Cross AUC ${pct(cross.mean_roc_auc)} · Acc ${pct(cross.mean_accuracy)} (${waterImg?.selected_model || 'logreg'})`
                : 'MobileNetV3-Small ONNX'}
            </CardContent>
          </Card>
        </div>
      </AsyncBoundary>

      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="size-4 text-accent" aria-hidden="true" />
              Dashboard Interaktif Streamlit (Live Embed)
            </CardTitle>
            <CardDescription>
              Eksplorasi dataset, perbandingan kandidat algoritma, confusion matrix, dan simulasi langsung 4 model.
            </CardDescription>
          </div>
          <Badge variant={payload?.online ? 'success' : 'secondary'}>
            {payload?.online ? 'API ML Online' : 'Streamlit Mandiri'}
          </Badge>
        </CardHeader>
        <CardContent>
          <div className="overflow-hidden rounded-md border border-line bg-paper">
            <iframe
              key={embedKey}
              src={embedUrl}
              title="Dashboard Data Science Streamlit Tirta Mandiri"
              className="h-[760px] w-full border-0"
              loading="lazy"
              allow="camera"
            />
          </div>
          <p className="mt-2.5 text-xs text-muted">
            Jika pratinjau masih memuat karena Streamlit Cloud sedang bangun dari mode hemat daya atau diblokir pengaturan cookie browser, klik{' '}
            <a
              href={STREAMLIT_URL}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-accent underline underline-offset-4"
            >
              Buka Dashboard Streamlit di Tab Baru
            </a>
            .
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
