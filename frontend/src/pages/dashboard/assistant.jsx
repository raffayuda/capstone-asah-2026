import { Database, History, RefreshCw, Settings2, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'

import { ChatPanel } from '@/components/chat-panel'
import { PageHeader } from '@/components/page-header'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuth } from '@/context/auth-context'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints } from '@/lib/api'
import { formatDateTime } from '@/lib/format'

const CHANNEL_OPTIONS = [
  { value: 'ALL', label: 'Semua Kanal' },
  { value: 'WEB_DASHBOARD', label: 'Chat Dashboard' },
  { value: 'WEB_PUBLIC', label: 'Chat Web Publik' },
  { value: 'WHATSAPP', label: 'Bot WhatsApp' },
  { value: 'TELEGRAM', label: 'Bot Telegram' },
  { value: 'VISION_WATER', label: 'Vision Air' },
  { value: 'VISION_OCR', label: 'Vision OCR' },
]

export function Assistant() {
  const { isOwner } = useAuth()
  const [channelFilter, setChannelFilter] = useState('ALL')
  const [syncingRag, setSyncingRag] = useState(false)

  const { data, loading } = useApiResource(({ signal }) =>
    api.get(endpoints.aiStatus, { signal }),
  )
  const ragRes = useApiResource(({ signal }) =>
    api.get(endpoints.aiRagStatus, { signal }),
  )
  const historyRes = useApiResource(
    ({ signal }) =>
      api.get(endpoints.aiHistory, {
        params: {
          limit: 20,
          ...(channelFilter !== 'ALL' ? { channel: channelFilter } : {}),
        },
        signal,
      }),
    [channelFilter],
  )

  const status = data?.data ?? null
  const enabled = status?.enabled ?? false
  const ragStatus = ragRes.data?.data ?? null
  const historyItems = historyRes.data?.data?.items ?? []

  async function handleReindexRag() {
    setSyncingRag(true)
    try {
      const res = await api.post(endpoints.aiRagReindex, {})
      const info = res?.data ?? {}
      toast.success(
        `Indeks RAG disinkronkan (${info.totalChunks ?? 0} chunk via ${info.vectorBackend || 'FAISS'}).`,
      )
      ragRes.reload()
    } catch (err) {
      toast.error(err?.message || 'Gagal menyinkronkan indeks RAG.')
    } finally {
      setSyncingRag(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Asisten Depot & Log Gen AI"
        description="Tanya informasi depot dengan retrieval vektor RAG (FAISS) dan pantau riwayat interaksi AI yang tersimpan di PostgreSQL."
        actions={
          isOwner ? (
            <Button asChild variant="outline">
              <Link to="/dashboard/pengaturan-ai">
                <Settings2 aria-hidden="true" />
                Pengaturan model
              </Link>
            </Button>
          ) : null
        }
      />

      {!loading && !enabled && (
        <Alert variant="warning">
          <AlertTitle>Model generatif belum dikonfigurasi</AlertTitle>
          <AlertDescription>
            Isi <code className="font-mono">OPENROUTER_API_KEY</code> pada environment
            backend, lalu pilih model di halaman pengaturan model. Asisten akan aktif
            setelah kunci API tersedia.
          </AlertDescription>
        </Alert>
      )}

      {!loading && enabled && (
        <Alert variant="info">
          <AlertTitle>Model aktif: {status?.model}</AlertTitle>
          <AlertDescription>
            {status?.modelSource === 'database'
              ? 'Model diatur dari dashboard.'
              : 'Model berasal dari environment variable OPENROUTER_MODEL.'}
            {status?.classifierConfigured
              ? ' Klasifikasi intent (FastAPI) & vektor RAG aktif sebelum menjawab.'
              : ' Menggunakan konteks database depot & fallback RAG.'}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Percakapan Asisten</CardTitle>
            <CardDescription>
              Percakapan tersimpan di database secara otomatis beserta sumber RAG dan deteksi intent.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ChatPanel
              endpoint={endpoints.aiChat}
              historyEndpoint={endpoints.aiHistory}
              sessionStorageKey="tm_staff_chat_session"
              disabled={!enabled}
              disabledReason="Model generatif belum dikonfigurasi."
              showMeta
              emptyHint="Tanyakan harga, jam operasional, layanan, atau alamat depot."
              onReplySaved={() => historyRes.reload()}
            />
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Sparkles className="size-4 text-accent" aria-hidden="true" />
                  Status Sistem RAG & Vector DB
                </CardTitle>
                <CardDescription>
                  Embedding OpenRouter + indeks FAISS (`IndexFlatIP`).
                </CardDescription>
              </div>
              {isOwner ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleReindexRag}
                  disabled={syncingRag || !enabled}
                >
                  <RefreshCw className={`size-3.5 ${syncingRag ? 'animate-spin' : ''}`} aria-hidden="true" />
                  Sinkronkan
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex items-center justify-between border-b border-line pb-1.5">
                <span className="text-muted">Model Embedding</span>
                <span className="font-mono text-ink">{ragStatus?.embeddingModel || '—'}</span>
              </div>
              <div className="flex items-center justify-between border-b border-line pb-1.5">
                <span className="text-muted">Chunk Tersimpan (DB)</span>
                <span className="font-semibold text-ink">{ragStatus?.storedChunks ?? 0} dokumen</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Vector DB FAISS</span>
                <Badge variant={ragStatus?.faiss?.indexed ? 'success' : 'secondary'}>
                  {ragStatus?.faiss?.indexed
                    ? `Aktif (${ragStatus.faiss.total_chunks} vektor · ${ragStatus.faiss.dimension ?? '?'}d)`
                    : ragStatus?.faiss?.vector_backend === 'faiss'
                      ? 'Siap (auto-sync saat chat)'
                      : 'Fallback Cosine DB'}
                </Badge>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <History className="size-4 text-accent" aria-hidden="true" />
                  Riwayat Layanan Gen AI
                </CardTitle>
                <CardDescription>
                  Log terbaru dari PostgreSQL (<code className="font-mono">AiInteractionLog</code>).
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Select value={channelFilter} onValueChange={setChannelFilter}>
                  <SelectTrigger className="h-8 w-[148px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CHANNEL_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button size="icon-sm" variant="outline" onClick={historyRes.reload} aria-label="Segarkan riwayat AI">
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {historyItems.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded border border-dashed border-line py-8 text-center text-xs text-muted">
                  <Database className="size-4" aria-hidden="true" />
                  Belum ada riwayat interaksi AI pada kanal ini.
                </div>
              ) : (
                <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
                  {historyItems.map((item) => (
                    <div key={item.id} className="rounded border border-line bg-paper p-3 text-xs space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline">{item.channel}</Badge>
                          {item.intentLabel ? (
                            <Badge variant="secondary">{item.intentLabel}</Badge>
                          ) : null}
                          {item.engine ? (
                            <span className="font-mono text-[10px] text-muted">{item.engine}</span>
                          ) : null}
                        </div>
                        <span className="text-[10.5px] text-muted">{formatDateTime(item.createdAt)}</span>
                      </div>
                      <p className="font-medium text-ink">Q: {item.userMessage}</p>
                      <p className="line-clamp-3 text-ink-soft">A: {item.assistantReply}</p>
                      {item.model ? (
                        <p className="font-mono text-[10px] text-muted">
                          {item.model}{item.latencyMs != null ? ` · ${item.latencyMs} ms` : ''}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
