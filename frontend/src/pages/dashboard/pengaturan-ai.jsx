import { Search } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { BotControlCard } from '@/components/bot-control-card'
import { PageHeader } from '@/components/page-header'
import { ErrorState, LoadingState } from '@/components/state-blocks'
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
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints } from '@/lib/api'

const SOURCE_LABEL = {
  database: 'Diatur dari dashboard',
  env: 'Dari environment',
  default: 'Nilai default',
}

function toForm(effective) {
  return {
    model: effective?.model ?? '',
    temperature: String(effective?.temperature ?? 0.3),
    maxTokens: String(effective?.maxTokens ?? 600),
    systemPrompt: effective?.systemPrompt ?? '',
  }
}

function PengaturanAiContent({ settings }) {
  const [form, setForm] = useState(() => toForm(settings?.effective))
  const [status, setStatus] = useState(() => ({
    apiKeyConfigured: settings?.apiKeyConfigured ?? false,
    source: settings?.source?.model ?? 'default',
  }))
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')
  const [models, setModels] = useState(null)
  const [modelsLoading, setModelsLoading] = useState(false)

  function applyResponse(response) {
    const payload = response?.data
    if (!payload) return
    setForm(toForm(payload.effective))
    setStatus({
      apiKeyConfigured: payload.apiKeyConfigured ?? false,
      source: payload.source?.model ?? 'default',
    })
  }

  async function handleSave(event) {
    event.preventDefault()
    setSaving(true)

    try {
      const response = await api.patch(endpoints.aiSettings, {
        model: form.model.trim() || null,
        temperature: Number.parseFloat(form.temperature),
        maxTokens: Number.parseInt(form.maxTokens, 10),
        systemPrompt: form.systemPrompt.trim() || null,
      })
      applyResponse(response)
      toast.success('Pengaturan model disimpan.')
    } catch (caught) {
      toast.error(caught?.message || 'Gagal menyimpan pengaturan.')
    } finally {
      setSaving(false)
    }
  }

  async function handleReset() {
    setSaving(true)
    try {
      const response = await api.patch(endpoints.aiSettings, {
        model: null,
        temperature: null,
        maxTokens: null,
        systemPrompt: null,
      })
      applyResponse(response)
      toast.success('Pengaturan dikembalikan ke default environment.')
    } catch (caught) {
      toast.error(caught?.message || 'Gagal mengembalikan pengaturan.')
    } finally {
      setSaving(false)
    }
  }

  async function handleSearchModels(event) {
    event?.preventDefault()
    setModelsLoading(true)
    try {
      const response = await api.get(endpoints.aiModels, {
        params: { search: search.trim(), limit: 60 },
      })
      setModels(response?.data?.items ?? [])
    } catch (caught) {
      toast.error(caught?.message || 'Gagal mengambil daftar model OpenRouter.')
    } finally {
      setModelsLoading(false)
    }
  }

  return (
    <>
      {!status.apiKeyConfigured && (
        <Alert variant="warning">
          <AlertTitle>Kunci OpenRouter belum ada</AlertTitle>
          <AlertDescription>
            Isi <code className="font-mono">OPENROUTER_API_KEY</code> pada file{' '}
            <code className="font-mono">.env</code> backend lalu jalankan ulang server.
            Tanpa kunci API, pengaturan di halaman ini tetap tersimpan tetapi chatbot
            belum dapat menjawab.
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
        <span>Status:</span>
        <Badge variant={status.apiKeyConfigured ? 'success' : 'warning'}>
          {status.apiKeyConfigured ? 'API key tersedia' : 'API key belum ada'}
        </Badge>
        <Badge variant="secondary">Sumber: {SOURCE_LABEL[status.source] ?? '-'}</Badge>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Model &amp; parameter</CardTitle>
            <CardDescription>
              Perubahan langsung berlaku untuk percakapan berikutnya tanpa restart server.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="ai-model">ID model OpenRouter</Label>
                <Input
                  id="ai-model"
                  value={form.model}
                  onChange={(event) => setForm((prev) => ({ ...prev, model: event.target.value }))}
                  placeholder="mis. openai/gpt-4o-mini"
                />
                <p className="text-xs text-slate-400">
                  Kosongkan untuk memakai default environment ({settings?.envDefaults?.model}).
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="ai-temperature">Temperature (0–2)</Label>
                  <Input
                    id="ai-temperature"
                    type="number"
                    step="0.1"
                    min="0"
                    max="2"
                    value={form.temperature}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, temperature: event.target.value }))
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ai-maxtokens">Max tokens (1–8000)</Label>
                  <Input
                    id="ai-maxtokens"
                    type="number"
                    min="1"
                    max="8000"
                    value={form.maxTokens}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, maxTokens: event.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="ai-prompt">System prompt</Label>
                <Textarea
                  id="ai-prompt"
                  value={form.systemPrompt}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, systemPrompt: event.target.value }))
                  }
                  rows={8}
                  className="font-mono text-xs"
                />
                <p className="text-xs text-slate-400">
                  Pertahankan instruksi agar jawaban hanya bersumber dari konteks depot.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button type="submit" loading={saving}>
                  Simpan pengaturan
                </Button>
                <Button type="button" variant="outline" onClick={handleReset} disabled={saving}>
                  Kembalikan ke default environment
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Daftar model OpenRouter</CardTitle>
            <CardDescription>
              Cari model, lalu klik “Pakai” untuk mengisi ID model di form.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <form onSubmit={handleSearchModels} className="flex gap-2">
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="mis. gpt-4o, claude, gemini flash"
                aria-label="Cari model OpenRouter"
              />
              <Button type="submit" variant="outline" loading={modelsLoading}>
                <Search aria-hidden="true" />
                Cari
              </Button>
            </form>

            {models === null && (
              <p className="text-sm text-slate-400">
                Tekan “Cari” untuk memuat daftar model dari OpenRouter.
              </p>
            )}

            {models !== null && models.length === 0 && (
              <p className="text-sm text-slate-400">Tidak ada model yang cocok.</p>
            )}

            {models !== null && models.length > 0 && (
              <ul className="max-h-96 space-y-2 overflow-y-auto pr-1">
                {models.map((model) => (
                  <li key={model.id} className="rounded-xl border border-slate-200 p-3 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-800">{model.name}</p>
                        <p className="truncate font-mono text-xs text-slate-500">{model.id}</p>
                        <p className="mt-1 text-xs text-slate-400">
                          Konteks{' '}
                          {model.contextLength
                            ? model.contextLength.toLocaleString('id-ID')
                            : '-'}{' '}
                          token
                          {model.promptUsdPerMillion != null
                            ? ` · ~$${model.promptUsdPerMillion}/juta token masuk`
                            : ''}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setForm((prev) => ({ ...prev, model: model.id }))
                          toast.success(`ID model diisi: ${model.id}`)
                        }}
                      >
                        Pakai
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  )
}

export function PengaturanAi() {
  const { data, loading, error, reload } = useApiResource(({ signal }) =>
    api.get(endpoints.aiSettings, { signal }),
  )

  if (loading) return <LoadingState rows={4} />
  if (error) return <ErrorState error={error} onRetry={reload} />

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengaturan Model AI"
        description="Pilih model generatif OpenRouter. Tempel (copas) ID model dari openrouter.ai/models, lalu simpan."
      />
      <BotControlCard />
      <PengaturanAiContent settings={data?.data ?? null} />
    </div>
  )
}
