import { Bot, RefreshCw, Send, User } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/input'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'

const SUGGESTIONS = [
  'Berapa harga galon isi ulang?',
  'Depot buka sampai jam berapa?',
  'Alamat depot di mana?',
]

const CLARIFICATION_LABEL = 'Perlu klarifikasi'

function ChatBubble({ message, showMeta }) {
  const isUser = message.role === 'user'
  const isError = message.variant === 'error'

  return (
    <div className={cn('flex gap-2.5', isUser ? 'flex-row-reverse' : 'flex-row')}>
      <span
        className={cn(
          'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full',
          isUser ? 'bg-brand-100 text-brand-700' : 'bg-slate-100 text-slate-600',
        )}
        aria-hidden="true"
      >
        {isUser ? <User className="size-4" /> : <Bot className="size-4" />}
      </span>

      <div className={cn('max-w-[85%] space-y-1.5', isUser && 'items-end text-right')}>
        <div
          className={cn(
            'rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap',
            isUser
              ? 'bg-brand-600 text-white'
              : isError
                ? 'border border-red-200 bg-red-50 text-red-800'
                : 'border border-slate-200 bg-white text-slate-700',
          )}
        >
          {message.content}
        </div>

        {showMeta && !isUser && !isError && (message.model || message.classification) && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
            {message.model && <span className="rounded-md bg-slate-100 px-1.5 py-0.5">{message.model}</span>}
            {message.classification?.available && (
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5">
                {message.classification.label}
                {typeof message.classification.confidence === 'number'
                  ? ` · ${(message.classification.confidence * 100).toFixed(0)}%`
                  : ''}
              </span>
            )}
            {message.needsClarification && (
              <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-amber-700">
                {CLARIFICATION_LABEL}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export function ChatPanel({
  endpoint,
  disabled = false,
  disabledReason,
  showMeta = false,
  emptyHint = 'Mulai percakapan dengan menulis pertanyaan tentang depot.',
  className,
  compact = false,
}) {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const scrollRef = useRef(null)

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, sending])

  async function send(text) {
    const value = text.trim()
    if (!value || sending || disabled) return

    const history = messages
      .filter((message) => !message.variant)
      .map(({ role, content }) => ({ role, content }))

    setMessages((previous) => [...previous, { role: 'user', content: value }])
    setInput('')
    setSending(true)

    try {
      const response = await api.post(endpoint, { message: value, history })
      const data = response?.data ?? {}

      setMessages((previous) => [
        ...previous,
        {
          role: 'assistant',
          content: data.reply || 'Maaf, tidak ada jawaban yang diterima.',
          model: data.model ?? null,
          classification: data.classification ?? null,
          needsClarification: data.classification?.needsClarification ?? false,
        },
      ])
    } catch (caught) {
      setMessages((previous) => [
        ...previous,
        {
          role: 'assistant',
          variant: 'error',
          content:
            caught?.message ||
            'Terjadi kendala saat menghubungi asisten. Silakan coba lagi.',
        },
      ])
    } finally {
      setSending(false)
    }
  }

  function handleSubmit(event) {
    event.preventDefault()
    send(input)
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      send(input)
    }
  }

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-label="Percakapan asisten depot"
        className={cn(
          'flex flex-1 flex-col gap-4 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50/60 p-4',
          // `min-h-0` penting agar area ini boleh menyusut di dalam panel pendek
          // (widget melayang); tanpa itu input bisa terdorong keluar panel.
          compact ? 'min-h-0' : 'min-h-72',
        )}
      >
        {messages.length === 0 && !sending && (
          <div
            className={cn(
              'flex flex-1 flex-col items-center justify-center gap-2 text-center',
              compact ? 'py-4' : 'py-8',
            )}
          >
            <span className="flex size-11 items-center justify-center rounded-full bg-white text-slate-400 shadow-xs">
              <Bot className="size-5" aria-hidden="true" />
            </span>
            <p className="max-w-sm text-sm text-slate-500">{emptyHint}</p>
          </div>
        )}

        {messages.map((message, index) => (
          <ChatBubble key={index} message={message} showMeta={showMeta} />
        ))}

        {sending && (
          <div className="flex items-center gap-2.5 text-sm text-slate-500">
            <span className="flex size-8 items-center justify-center rounded-full bg-slate-100 text-slate-600">
              <Bot className="size-4" aria-hidden="true" />
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5">
              <RefreshCw className="size-3.5 animate-spin" aria-hidden="true" />
              Asisten sedang menyusun jawaban…
            </span>
          </div>
        )}
      </div>

      {messages.length === 0 && !disabled && (
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => send(suggestion)}
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 transition-colors hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700"
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex items-end gap-2">
        <label htmlFor="chat-input" className="sr-only">
          Tulis pesan
        </label>
        <Textarea
          id="chat-input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={disabled ? disabledReason : 'Tulis pertanyaan Anda…'}
          disabled={disabled || sending}
          rows={2}
          className="min-h-10 resize-none"
        />
        <Button type="submit" disabled={disabled || sending || !input.trim()} aria-label="Kirim pesan">
          <Send aria-hidden="true" />
          Kirim
        </Button>
      </form>

      {!compact && (
        <p className="text-xs text-slate-400">
          Jawaban diambil dari informasi resmi depot. Unggahan bukti pembayaran dan data
          transaksi tidak pernah dikirim ke layanan AI.
        </p>
      )}
    </div>
  )
}
