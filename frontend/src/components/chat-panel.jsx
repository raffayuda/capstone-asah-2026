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
          'mt-0.5 grid size-7 shrink-0 place-items-center border',
          isUser
            ? 'border-ink bg-ink text-white'
            : 'border-line bg-white text-muted',
        )}
        aria-hidden="true"
      >
        {isUser ? (
          <User className="size-3.5" strokeWidth={1.7} />
        ) : (
          <Bot className="size-3.5" strokeWidth={1.7} />
        )}
      </span>

      <div className={cn('max-w-[85%] space-y-1.5', isUser && 'items-end text-right')}>
        <div
          className={cn(
            'rounded-[2px] px-3.5 py-2.5 text-[13px] leading-6 whitespace-pre-wrap',
            isUser
              ? 'bg-ink text-white'
              : isError
                ? 'border border-red-200 bg-red-50 text-red-800'
                : 'border border-line bg-white text-ink-soft',
          )}
        >
          {message.content}
        </div>

        {showMeta &&
        !isUser &&
        !isError &&
        (message.model || message.classification || message.toolCalls?.length) ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {message.model ? (
              <span className="border border-line bg-mist px-1.5 py-0.5 font-mono text-[9.5px] tracking-wide text-muted">
                {message.model}
              </span>
            ) : null}
            {message.toolCalls?.map((tool, toolIdx) => (
              <span
                key={`${tool.name}-${toolIdx}`}
                className="border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[9.5px] tracking-wide text-emerald-800"
              >
                tool: {tool.name}
              </span>
            ))}
            {message.classification?.available ? (
              <span className="border border-line bg-mist px-1.5 py-0.5 font-mono text-[9.5px] tracking-wide text-muted">
                {message.classification.label}
                {typeof message.classification.confidence === 'number'
                  ? ` · ${(message.classification.confidence * 100).toFixed(0)}%`
                  : ''}
              </span>
            ) : null}
            {message.rag?.usedRag ? (
              <span className="border border-sky-200 bg-sky-50 px-1.5 py-0.5 font-mono text-[9.5px] tracking-wide text-sky-800">
                RAG: {message.rag.backend === 'faiss' ? 'FAISS' : 'Vector'} · {message.rag.matchCount} sumber
              </span>
            ) : null}
            {message.needsClarification ? (
              <span className="border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-mono text-[9.5px] tracking-wide text-amber-800">
                {CLARIFICATION_LABEL}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}

function getOrCreateSessionId(storageKey) {
  if (!storageKey || typeof window === 'undefined') return null
  try {
    const existing = window.localStorage.getItem(storageKey)
    if (existing && existing.length >= 8) return existing
    const created =
      typeof window.crypto?.randomUUID === 'function'
        ? window.crypto.randomUUID()
        : `ses_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
    window.localStorage.setItem(storageKey, created)
    return created
  } catch {
    return null
  }
}

export function ChatPanel({
  endpoint,
  historyEndpoint = null,
  sessionStorageKey = null,
  disabled = false,
  disabledReason,
  showMeta = false,
  emptyHint = 'Mulai percakapan dengan menulis pertanyaan tentang depot.',
  className,
  compact = false,
  onReplySaved = null,
}) {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [sessionId] = useState(() => getOrCreateSessionId(sessionStorageKey))
  const scrollRef = useRef(null)

  useEffect(() => {
    if (!historyEndpoint || !sessionId) return undefined
    let active = true
    api
      .get(historyEndpoint, { params: { sessionId, limit: 20 } })
      .then((res) => {
        if (!active) return
        const rows = res?.data?.items
        if (!Array.isArray(rows) || rows.length === 0) return
        const restored = []
        for (const item of rows) {
          if (item.userMessage) {
            restored.push({ role: 'user', content: item.userMessage })
          }
          if (item.assistantReply && item.status !== 'ERROR') {
            restored.push({
              role: 'assistant',
              content: item.assistantReply,
              model: item.model ?? null,
              toolCalls: Array.isArray(item.toolCalls) ? item.toolCalls : [],
              classification: item.intentLabel
                ? { available: true, label: item.intentLabel, confidence: item.intentConfidence }
                : null,
              rag: Array.isArray(item.ragSources) && item.ragSources.length
                ? { usedRag: true, backend: item.engine?.includes('faiss') ? 'faiss' : 'vector', matchCount: item.ragSources.length }
                : null,
            })
          }
        }
        if (restored.length > 0) setMessages(restored)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [historyEndpoint, sessionId])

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
      const response = await api.post(endpoint, {
        message: value,
        ...(sessionId ? { sessionId } : {}),
        history,
      })
      const data = response?.data ?? {}

      setMessages((previous) => [
        ...previous,
        {
          role: 'assistant',
          content: data.reply || 'Maaf, tidak ada jawaban yang diterima.',
          model: data.model ?? null,
          toolCalls: Array.isArray(data.toolCalls) ? data.toolCalls : [],
          classification: data.classification ?? null,
          rag: data.rag ?? null,
          needsClarification: data.classification?.needsClarification ?? false,
        },
      ])
      if (typeof onReplySaved === 'function') onReplySaved(data)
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
          'flex flex-1 flex-col gap-4 overflow-y-auto border border-line bg-paper p-4',
          // `min-h-0` penting agar area ini boleh menyusut di dalam panel pendek
          // (widget melayang); tanpa itu input bisa terdorong keluar panel.
          compact ? 'min-h-0' : 'min-h-72',
        )}
      >
        {messages.length === 0 && !sending ? (
          <div
            className={cn(
              'flex flex-1 flex-col items-center justify-center gap-3 text-center',
              compact ? 'py-4' : 'py-8',
            )}
          >
            <span className="grid size-10 place-items-center border border-line bg-white text-muted">
              <Bot className="size-4" strokeWidth={1.6} aria-hidden="true" />
            </span>
            <p className="max-w-[38ch] text-[12.5px] leading-6 text-muted">
              {emptyHint}
            </p>
          </div>
        ) : null}

        {messages.map((message, index) => (
          <ChatBubble key={index} message={message} showMeta={showMeta} />
        ))}

        {sending ? (
          <div className="flex items-center gap-2.5 text-[12.5px] text-muted">
            <span className="grid size-7 place-items-center border border-line bg-white text-muted">
              <Bot className="size-3.5" strokeWidth={1.7} aria-hidden="true" />
            </span>
            <span className="inline-flex items-center gap-2 border border-line bg-white px-3 py-2">
              <RefreshCw className="size-3.5 animate-spin" aria-hidden="true" />
              Asisten sedang menyusun jawaban
            </span>
          </div>
        ) : null}
      </div>

      {messages.length === 0 && !disabled ? (
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => send(suggestion)}
              className="rounded-[2px] border border-line bg-white px-2.5 py-1.5 text-[11.5px] text-ink-soft transition-colors hover:border-ink hover:bg-mist"
            >
              {suggestion}
            </button>
          ))}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="flex items-end gap-2">
        <label htmlFor="chat-input" className="sr-only">
          Tulis pesan
        </label>
        <Textarea
          id="chat-input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={disabled ? disabledReason : 'Tulis pertanyaan Anda'}
          disabled={disabled || sending}
          rows={2}
          className="min-h-10 resize-none"
        />
        <Button
          type="submit"
          disabled={disabled || sending || !input.trim()}
          aria-label="Kirim pesan"
        >
          <Send aria-hidden="true" />
          Kirim
        </Button>
      </form>

      {!compact ? (
        <p className="text-[11px] leading-5 text-muted">
          Jawaban diambil dari informasi resmi depot. Unggahan bukti pembayaran
          dan data transaksi tidak pernah dikirim ke layanan AI.
        </p>
      ) : null}
    </div>
  )
}
