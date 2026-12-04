import { CheckCircle2, ExternalLink, RefreshCw, Send, Webhook } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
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
import { Input, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/context/auth-context'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints, mediaUrl, pickItems } from '@/lib/api'
import { formatDateTime } from '@/lib/format'

export function TelegramPage() {
  const { isOwner } = useAuth()

  const statusRes = useApiResource(
    ({ signal }) => api.get(endpoints.telegramStatus, { signal }),
    [],
  )
  const messagesRes = useApiResource(
    ({ signal }) => api.get(endpoints.telegramMessages, { signal, params: { pageSize: 30 } }),
    [],
  )

  const status = statusRes.data?.data ?? null
  const messages = pickItems(messagesRes.data) ?? []

  const [chatId, setChatId] = useState('')
  const [replyText, setReplyText] = useState('')
  const [sending, setSending] = useState(false)

  const [webhookUrl, setWebhookUrl] = useState(() =>
    typeof window !== 'undefined' ? `${window.location.origin}/api/telegram/webhook` : '',
  )
  const [settingWebhook, setSettingWebhook] = useState(false)

  async function handleSend(event) {
    event.preventDefault()
    if (!chatId.trim() || !replyText.trim()) {
      toast.error('Isi Chat ID dan pesan balasan.')
      return
    }
    setSending(true)
    try {
      await api.post(endpoints.telegramSend, {
        chatId: chatId.trim(),
        message: replyText.trim(),
      })
      toast.success('Pesan Telegram terkirim')
      setReplyText('')
      messagesRes.reload()
    } catch (error) {
      toast.error(error?.message || 'Gagal mengirim pesan Telegram')
    } finally {
      setSending(false)
    }
  }

  async function handleSetWebhook(event) {
    event.preventDefault()
    if (!webhookUrl.trim()) return
    setSettingWebhook(true)
    try {
      await api.post(endpoints.telegramSetWebhook, { url: webhookUrl.trim() })
      toast.success('Webhook Telegram berhasil didaftarkan')
      statusRes.reload()
    } catch (error) {
      toast.error(error?.message || 'Gagal mendaftarkan webhook Telegram')
    } finally {
      setSettingWebhook(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bot Telegram"
        description="Bot Telegram untuk memesan galon, mengirim gambar QRIS otomatis, dan menerima foto bukti transfer langsung ke antrean pesanan."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              statusRes.reload()
              messagesRes.reload()
            }}
          >
            <RefreshCw aria-hidden="true" />
            Muat ulang
          </Button>
        }
      />

      <AsyncBoundary
        loading={statusRes.loading}
        error={statusRes.error}
        onRetry={statusRes.reload}
        loadingRows={3}
      >
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                <span>Status Bot Telegram</span>
                <Badge variant={status?.enabled ? 'success' : 'warning'}>
                  {status?.enabled ? 'Aktif' : status?.configured ? 'Token siap (Nonaktif)' : 'Belum dikonfigurasi'}
                </Badge>
              </CardTitle>
              <CardDescription>
                {status?.bot
                  ? `Terhubung sebagai @${status.bot.username} (${status.bot.firstName})`
                  : 'Isi TELEGRAM_BOT_TOKEN & TELEGRAM_BOT_ENABLED=true di environment backend.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5 text-sm">
              <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                <p>Mode balasan: <strong>{status?.replyMode || 'rules'}</strong></p>
                <p>Auto draf pesanan: <strong>{status?.autoOrder ? 'Aktif' : 'Nonaktif'}</strong></p>
                <p>Secret webhook: <strong>{status?.webhookReady ? 'Terisi' : 'Belum diisi'}</strong></p>
              </div>

              {isOwner ? (
                <form onSubmit={handleSetWebhook} className="space-y-2 border-t border-slate-200 pt-4">
                  <Label htmlFor="tg-webhook">Daftarkan URL Webhook HTTPS</Label>
                  <div className="flex gap-2">
                    <Input
                      id="tg-webhook"
                      value={webhookUrl}
                      onChange={(e) => setWebhookUrl(e.target.value)}
                      placeholder="https://domain-anda.vercel.app/api/telegram/webhook"
                    />
                    <Button type="submit" variant="outline" loading={settingWebhook}>
                      <Webhook className="size-4" aria-hidden="true" />
                      Set
                    </Button>
                  </div>
                </form>
              ) : null}

              <form onSubmit={handleSend} className="space-y-3 border-t border-slate-200 pt-4">
                <p className="text-xs font-semibold tracking-wide text-slate-700 uppercase">
                  Balas Manual ke Pelanggan
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="tg-chatid">Chat ID</Label>
                  <Input
                    id="tg-chatid"
                    value={chatId}
                    onChange={(e) => setChatId(e.target.value)}
                    placeholder="Klik salah satu chat di sebelah atau isi Chat ID"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="tg-reply">Pesan</Label>
                  <Textarea
                    id="tg-reply"
                    rows={3}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Tulis balasan ke pelanggan Telegram..."
                  />
                </div>
                <Button type="submit" loading={sending} className="w-full">
                  <Send className="size-4" aria-hidden="true" />
                  Kirim Pesan Telegram
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CheckCircle2 className="size-4 text-brand-600" aria-hidden="true" />
                Log Percakapan & Foto Masuk
              </CardTitle>
              <CardDescription>
                Foto bukti pembayaran yang dikirim ke bot otomatis tersimpan ke antrean pesanan.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {messages.length === 0 ? (
                <EmptyState
                  icon={Send}
                  title="Belum ada pesan Telegram"
                  description="Pesan masuk dan foto dari bot Telegram akan tampil di sini."
                />
              ) : (
                <ul className="space-y-2.5">
                  {messages.map((msg) => (
                    <li
                      key={msg.id}
                      className="rounded-lg border border-slate-200 bg-white p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>
                          <strong>{msg.direction === 'IN' ? msg.contactName || 'Pelanggan' : 'Depot'}</strong>{' '}
                          {msg.username ? `(@${msg.username})` : ''} ·{' '}
                          <button
                            type="button"
                            onClick={() => setChatId(msg.chatId)}
                            className="font-mono underline hover:text-brand-600"
                          >
                            ID: {msg.chatId}
                          </button>
                        </span>
                        <span>{formatDateTime(msg.createdAt)}</span>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap text-slate-800">
                        {msg.body || '(foto / lampiran)'}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        {msg.mediaStorageKey ? (
                          <a
                            href={mediaUrl(`${endpoints.telegramMessages}/${msg.id}/media`)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-brand-600 underline"
                          >
                            <ExternalLink className="size-3" aria-hidden="true" />
                            Lihat foto
                          </a>
                        ) : null}
                        {msg.order ? (
                          <Link
                            to={`/dashboard/pesanan/${msg.order.id}`}
                            className="font-mono text-[11px] font-semibold text-emerald-700 underline"
                          >
                            Pesanan {msg.order.orderNumber}
                          </Link>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </AsyncBoundary>
    </div>
  )
}
