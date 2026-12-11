import { Bot, MessageSquare, RotateCcw, Send } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'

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
import { Switch } from '@/components/ui/switch'
import { useAuth } from '@/context/auth-context'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints } from '@/lib/api'

export function getBotBadgeMeta(status) {
  if (!status) {
    return { variant: 'neutral', label: 'Memuat...' }
  }
  if (!status.configured && !status.settingEnabled) {
    return { variant: 'neutral', label: 'Nonaktif (Token Belum Diisi)' }
  }
  if (!status.configured && status.settingEnabled) {
    return { variant: 'warning', label: 'Sakelar Aktif · Menunggu Token Env' }
  }
  if (status.enabled) {
    return { variant: 'success', label: 'Aktif' }
  }
  return { variant: 'warning', label: 'Dimatikan dari Dashboard' }
}

const CHANNEL_META = [
  {
    key: 'whatsapp',
    title: 'Bot WhatsApp (Fonnte)',
    subtitle: 'Balas otomatis pesan masuk pelanggan & catat pesanan via WhatsApp.',
    endpointStatus: endpoints.whatsappStatus,
    endpointSettings: endpoints.whatsappSettings,
    icon: MessageSquare,
    switchLabel: 'Aktifkan Bot WhatsApp',
  },
  {
    key: 'telegram',
    title: 'Bot Telegram',
    subtitle: 'Balas otomatis chat pelanggan Telegram, draf pesanan, & bukti QRIS.',
    endpointStatus: endpoints.telegramStatus,
    endpointSettings: endpoints.telegramSettings,
    icon: Send,
    switchLabel: 'Aktifkan Bot Telegram',
  },
]

function ChannelControlRow({ meta, status, onUpdate, savingKey, isOwner }) {
  const Icon = meta.icon
  const badge = getBotBadgeMeta(status)
  const isSaving = savingKey.startsWith(`${meta.key}:`)
  const settingEnabled = Boolean(status?.settingEnabled)
  const autoOrder = Boolean(status?.autoOrder)
  const replyMode = status?.replyMode === 'ai' ? 'ai' : 'rules'

  return (
    <div className="rounded-[2px] border border-line bg-mist/40 p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="mt-0.5 rounded-[2px] border border-line bg-white p-1.5 text-ink">
            <Icon className="size-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-medium text-ink">{meta.title}</p>
              <Badge variant={badge.variant}>{badge.label}</Badge>
              {status?.source === 'database' && (
                <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                  Override Dashboard
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-muted">{meta.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <label
            htmlFor={`bot-toggle-${meta.key}`}
            className="text-xs font-medium text-ink-soft select-none cursor-pointer"
          >
            {settingEnabled ? 'Aktif' : 'Nonaktif'}
          </label>
          <Switch
            id={`bot-toggle-${meta.key}`}
            aria-label={meta.switchLabel}
            checked={settingEnabled}
            disabled={!isOwner || isSaving || !status}
            onCheckedChange={(checked) =>
              onUpdate(meta, { enabled: checked }, `${meta.key}:enabled`)
            }
          />
        </div>
      </div>

      <div className="grid gap-3 border-t border-line/80 pt-3 sm:grid-cols-2">
        <div className="space-y-1">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
            Mode Balasan
          </p>
          <Select
            value={replyMode}
            disabled={!isOwner || isSaving || !status}
            onValueChange={(value) =>
              onUpdate(meta, { replyMode: value }, `${meta.key}:replyMode`)
            }
          >
            <SelectTrigger aria-label={`Mode balasan ${meta.title}`} className="h-9 rounded-[2px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="rules">Aturan Cepat Depot (Rules)</SelectItem>
              <SelectItem value="ai">AI Generatif + Knowledge RAG</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center justify-between rounded-[2px] border border-line bg-white px-3 py-2">
          <div>
            <p className="text-xs font-medium text-ink">Auto-Catat Pesanan</p>
            <p className="text-[11px] text-muted">Buat pesanan otomatis dari chat masuk.</p>
          </div>
          <Switch
            aria-label={`Auto-catat pesanan ${meta.title}`}
            checked={autoOrder}
            disabled={!isOwner || isSaving || !status}
            onCheckedChange={(checked) =>
              onUpdate(meta, { autoOrder: checked }, `${meta.key}:autoOrder`)
            }
          />
        </div>
      </div>

      {!status?.configured && (
        <p className="text-[11px] text-amber-800">
          Token integrasi {meta.key === 'whatsapp' ? 'Fonnte' : 'Bot Telegram'} belum diisi di
          environment server, tetapi preferensi sakelar tetap tersimpan.
        </p>
      )}

      {isOwner && status?.source === 'database' && (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted hover:text-ink"
            disabled={isSaving}
            onClick={() =>
              onUpdate(
                meta,
                { enabled: null, replyMode: null, autoOrder: null },
                `${meta.key}:reset`,
              )
            }
          >
            <RotateCcw className="mr-1 size-3" aria-hidden="true" />
            Kembalikan ke Default Server
          </Button>
        </div>
      )}
    </div>
  )
}

export function BotControlCard({ channels = ['whatsapp', 'telegram'] }) {
  const { isOwner } = useAuth()
  const [savingKey, setSavingKey] = useState('')

  const { data, loading, error, reload } = useApiResource(async ({ signal }) => {
    const [waRes, tgRes] = await Promise.all([
      channels.includes('whatsapp')
        ? api.get(endpoints.whatsappStatus, { signal })
        : Promise.resolve(null),
      channels.includes('telegram')
        ? api.get(endpoints.telegramStatus, { signal })
        : Promise.resolve(null),
    ])
    return {
      whatsapp: waRes?.data ?? null,
      telegram: tgRes?.data ?? null,
    }
  })

  async function handleUpdate(meta, patch, key) {
    setSavingKey(key)
    try {
      await api.patch(meta.endpointSettings, patch)
      await reload()
      if ('enabled' in patch) {
        if (patch.enabled === null) {
          toast.success(`${meta.title} dikembalikan ke default server.`)
        } else {
          toast.success(`${meta.title} ${patch.enabled ? 'diaktifkan' : 'dinonaktifkan'}.`)
        }
      } else if ('replyMode' in patch) {
        toast.success(
          `Mode balasan ${meta.title} diubah ke ${patch.replyMode === 'ai' ? 'AI Generatif' : 'Aturan Depot'}.`,
        )
      } else if ('autoOrder' in patch) {
        toast.success(
          `Auto-catat pesanan ${meta.title} ${patch.autoOrder ? 'diaktifkan' : 'dinonaktifkan'}.`,
        )
      }
    } catch (err) {
      toast.error(err?.message || `Gagal memperbarui ${meta.title}.`)
    } finally {
      setSavingKey('')
    }
  }

  const visibleChannels = CHANNEL_META.filter((item) => channels.includes(item.key))

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Bot className="size-4" aria-hidden="true" />
              Kontrol Bot WhatsApp &amp; Telegram
            </CardTitle>
            <CardDescription className="mt-1">
              Aktifkan atau matikan balasan otomatis bot tanpa perlu mengubah konfigurasi server.
              Pesan pelanggan yang masuk tetap tercatat di inbox.
            </CardDescription>
          </div>
          {!isOwner && <Badge variant="outline">Hanya Lihat (Staff)</Badge>}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading && !data ? (
          <p className="text-xs text-muted">Memuat status bot...</p>
        ) : error && !data ? (
          <div className="flex items-center justify-between gap-2 rounded-[2px] border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <span>{error.message || 'Gagal memuat status bot.'}</span>
            <Button type="button" size="sm" variant="outline" onClick={reload}>
              Coba Lagi
            </Button>
          </div>
        ) : (
          visibleChannels.map((meta) => (
            <ChannelControlRow
              key={meta.key}
              meta={meta}
              status={data?.[meta.key] ?? null}
              savingKey={savingKey}
              isOwner={isOwner}
              onUpdate={handleUpdate}
            />
          ))
        )}
      </CardContent>
    </Card>
  )
}

export function WhatsappBotBanner() {
  const { isOwner } = useAuth()
  const [saving, setSaving] = useState(false)
  const { data, loading, reload } = useApiResource(({ signal }) =>
    api.get(endpoints.whatsappStatus, { signal }),
  )

  const status = data?.data ?? null
  const badge = getBotBadgeMeta(status)
  const settingEnabled = Boolean(status?.settingEnabled)

  async function handleToggle(checked) {
    setSaving(true)
    try {
      await api.patch(endpoints.whatsappSettings, { enabled: checked })
      await reload()
      toast.success(`Bot WhatsApp ${checked ? 'diaktifkan' : 'dinonaktifkan'}.`)
    } catch (err) {
      toast.error(err?.message || 'Gagal mengubah status Bot WhatsApp.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="bg-mist/40">
      <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <MessageSquare className="size-4 shrink-0 text-ink" aria-hidden="true" />
          <span className="text-sm font-medium text-ink">Bot WhatsApp</span>
          <Badge variant={badge.variant}>{loading && !status ? 'Memuat...' : badge.label}</Badge>
          {status && (
            <span className="text-xs text-muted">
              Mode: {status.replyMode === 'ai' ? 'AI + RAG' : 'Aturan Depot'} ·{' '}
              {settingEnabled
                ? 'Pesan masuk dibalas otomatis'
                : 'Balas otomatis dimatikan (pesan tetap masuk)'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/dashboard/pengaturan-ai"
            className="text-xs font-medium text-muted underline-offset-4 hover:text-ink hover:underline"
          >
            Pengaturan Lengkap
          </Link>
          {isOwner && (
            <div className="flex items-center gap-2">
              <label
                htmlFor="wa-pesanan-switch"
                className="text-xs font-medium text-ink-soft cursor-pointer select-none"
              >
                {settingEnabled ? 'Aktif' : 'Nonaktif'}
              </label>
              <Switch
                id="wa-pesanan-switch"
                aria-label="Aktifkan atau matikan Bot WhatsApp"
                checked={settingEnabled}
                disabled={saving || !status}
                onCheckedChange={handleToggle}
              />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
