import {
  Database,
  FileText,
  History,
  Plus,
  RefreshCw,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react'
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
import { Input, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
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

  const [docMode, setDocMode] = useState('file')
  const [docTitle, setDocTitle] = useState('')
  const [docContent, setDocContent] = useState('')
  const [docFile, setDocFile] = useState(null)
  const [uploadingDoc, setUploadingDoc] = useState(false)
  const [deletingDocId, setDeletingDocId] = useState(null)

  const { data, loading } = useApiResource(({ signal }) =>
    api.get(endpoints.aiStatus, { signal }),
  )
  const ragRes = useApiResource(({ signal }) =>
    api.get(endpoints.aiRagStatus, { signal }),
  )
  const docsRes = useApiResource(({ signal }) =>
    api.get(endpoints.aiRagDocuments, { signal }),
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
  const docs = docsRes.data?.data?.items ?? []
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

  async function handleAddDocument(event) {
    event.preventDefault()
    if (uploadingDoc) return

    if (docMode === 'file' && !docFile) {
      toast.error('Pilih file PDF, TXT, MD, atau CSV terlebih dahulu.')
      return
    }
    if (docMode === 'text' && (!docTitle.trim() || docContent.trim().length < 20)) {
      toast.error('Judul dan isi teks dokumen minimal 20 karakter wajib diisi.')
      return
    }

    setUploadingDoc(true)
    try {
      let res
      if (docMode === 'file') {
        const formData = new FormData()
        formData.append('file', docFile)
        if (docTitle.trim()) formData.append('title', docTitle.trim())
        res = await api.upload(endpoints.aiRagDocuments, formData)
      } else {
        res = await api.post(endpoints.aiRagDocuments, {
          title: docTitle.trim(),
          content: docContent.trim(),
        })
      }

      const created = res?.data?.document
      toast.success(
        `Dokumen "${created?.title || 'Knowledge'}" disimpan & diindeks (${created?.chunkCount ?? 0} chunk).`,
      )
      setDocTitle('')
      setDocContent('')
      setDocFile(null)
      docsRes.reload()
      ragRes.reload()
    } catch (err) {
      toast.error(err?.message || 'Gagal mengunggah dokumen knowledge base.')
    } finally {
      setUploadingDoc(false)
    }
  }

  async function handleDeleteDocument(id) {
    setDeletingDocId(id)
    try {
      await api.delete(`${endpoints.aiRagDocuments}/${id}`)
      toast.success('Dokumen dihapus dan indeks RAG diperbarui.')
      docsRes.reload()
      ragRes.reload()
    } catch (err) {
      toast.error(err?.message || 'Gagal menghapus dokumen.')
    } finally {
      setDeletingDocId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Asisten Depot & Knowledge Base RAG"
        description="Unggah dokumen pengetahuan (PDF/TXT/MD) ke Vector DB FAISS, uji chatbot, dan pantau riwayat layanan AI di PostgreSQL."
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

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Percakapan Asisten</CardTitle>
            <CardDescription>
              Chatbot membaca data resmi depot ditambah seluruh dokumen RAG yang Anda unggah.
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
              emptyHint="Tanyakan harga, jam operasional, atau isi dokumen SOP yang baru diunggah."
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
                  Status RAG & Vector DB
                </CardTitle>
                <CardDescription>
                  Embedding OpenRouter + indeks FAISS (<code className="font-mono">IndexFlatIP</code>).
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
                <span className="text-muted">Total Chunk Terindeks</span>
                <span className="font-semibold text-ink">
                  {ragStatus?.storedChunks ?? 0} chunk ({docs.length} dokumen unggahan)
                </span>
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

          <Tabs defaultValue="documents" className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="documents">
                <FileText className="mr-1.5 size-3.5" aria-hidden="true" />
                Dokumen RAG ({docs.length})
              </TabsTrigger>
              <TabsTrigger value="history">
                <History className="mr-1.5 size-3.5" aria-hidden="true" />
                Riwayat Gen AI ({historyItems.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="documents" className="mt-3">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Dokumen Knowledge Base</CardTitle>
                  <CardDescription>
                    Unggah file PDF/TXT/MD/CSV atau tempelkan teks SOP, promo, maupun hasil uji lab.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {isOwner ? (
                    <form onSubmit={handleAddDocument} className="space-y-3 rounded border border-line bg-paper p-3">
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant={docMode === 'file' ? 'default' : 'outline'}
                          onClick={() => setDocMode('file')}
                        >
                          <Upload className="size-3.5" aria-hidden="true" />
                          Unggah File
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={docMode === 'text' ? 'default' : 'outline'}
                          onClick={() => setDocMode('text')}
                        >
                          <Plus className="size-3.5" aria-hidden="true" />
                          Input Teks
                        </Button>
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="rag-doc-title" className="text-xs">
                          Judul Dokumen {docMode === 'file' ? '(opsional, ikut nama file)' : '*'}
                        </Label>
                        <Input
                          id="rag-doc-title"
                          value={docTitle}
                          onChange={(e) => setDocTitle(e.target.value)}
                          placeholder="mis. SOP Garansi & Pengiriman Galon"
                          maxLength={160}
                        />
                      </div>

                      {docMode === 'file' ? (
                        <div className="space-y-1">
                          <Label htmlFor="rag-doc-file" className="text-xs">
                            File PDF / TXT / MD / CSV (maks. 3 MB)
                          </Label>
                          <Input
                            id="rag-doc-file"
                            type="file"
                            accept=".pdf,.txt,.md,.csv,.json,application/pdf,text/plain,text/markdown,text/csv"
                            onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                          />
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <Label htmlFor="rag-doc-content" className="text-xs">
                            Isi Pengetahuan Tambahan *
                          </Label>
                          <Textarea
                            id="rag-doc-content"
                            value={docContent}
                            onChange={(e) => setDocContent(e.target.value)}
                            rows={4}
                            placeholder="Tulis kebijakan promo, hasil uji lab, atau SOP pelayanan di sini..."
                          />
                        </div>
                      )}

                      <Button type="submit" size="sm" disabled={uploadingDoc || !enabled} className="w-full">
                        {uploadingDoc ? (
                          <>
                            <RefreshCw className="size-3.5 animate-spin" aria-hidden="true" />
                            Mengindeks ke FAISS...
                          </>
                        ) : (
                          'Simpan & Indeks ke RAG'
                        )}
                      </Button>
                    </form>
                  ) : null}

                  {docs.length === 0 ? (
                    <div className="rounded border border-dashed border-line py-6 text-center text-xs text-muted">
                      Belum ada dokumen tambahan. Saat ini RAG memakai Profil, Produk, FAQ, & Kualitas Air DB.
                    </div>
                  ) : (
                    <div className="max-h-[300px] space-y-2.5 overflow-y-auto pr-1">
                      {docs.map((doc) => (
                        <div key={doc.id} className="rounded border border-line bg-white p-3 text-xs space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-0.5">
                              <p className="font-semibold text-ink">{doc.title}</p>
                              <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-muted">
                                <Badge variant="secondary">{doc.chunkCount} chunk</Badge>
                                <span>{doc.fileName || 'teks manual'}</span>
                                <span>· {doc.charCount} karakter</span>
                              </div>
                            </div>
                            {isOwner ? (
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                onClick={() => handleDeleteDocument(doc.id)}
                                disabled={deletingDocId === doc.id}
                                aria-label={`Hapus ${doc.title}`}
                              >
                                <Trash2 className="size-3.5 text-red-600" aria-hidden="true" />
                              </Button>
                            ) : null}
                          </div>
                          <p className="line-clamp-2 text-[11px] text-ink-soft">{doc.preview}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="history" className="mt-3">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-3">
                  <div>
                    <CardTitle className="text-base">Riwayat Layanan Gen AI</CardTitle>
                    <CardDescription>
                      Tersimpan di <code className="font-mono">AiInteractionLog</code>.
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Select value={channelFilter} onValueChange={setChannelFilter}>
                      <SelectTrigger className="h-8 w-[140px] text-xs">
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
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  )
}
