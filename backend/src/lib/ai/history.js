import { prisma } from '../prisma.js'

/**
 * Pencatatan & pembacaan riwayat layanan Gen AI (Chatbot Web, WA, Telegram, Vision AI)
 * di database PostgreSQL agar persisten dan dapat diaudit di dashboard.
 */

function clip(value, maxLen = 4000) {
  if (value === null || value === undefined) return ''
  return String(value).trim().slice(0, maxLen)
}

export async function recordAiInteraction({
  sessionId = null,
  channel = 'WEB_PUBLIC',
  userId = null,
  userMessage,
  assistantReply,
  intentLabel = null,
  intentConfidence = null,
  ragSources = null,
  toolCalls = null,
  model = null,
  engine = null,
  usage = null,
  latencyMs = null,
  status = 'ANSWERED',
}) {
  if (!prisma?.aiInteractionLog) return null

  const cleanUserMsg = clip(userMessage, 2000)
  const cleanReply = clip(assistantReply, 4000)
  if (!cleanUserMsg && !cleanReply) return null

  try {
    return await prisma.aiInteractionLog.create({
      data: {
        sessionId: sessionId ? String(sessionId).slice(0, 100) : null,
        channel: String(channel || 'WEB_PUBLIC').slice(0, 40),
        userId: userId || null,
        userMessage: cleanUserMsg || '-',
        assistantReply: cleanReply || '-',
        intentLabel: intentLabel || null,
        intentConfidence: typeof intentConfidence === 'number' ? intentConfidence : null,
        ragSources: Array.isArray(ragSources) && ragSources.length > 0 ? ragSources : null,
        toolCalls: Array.isArray(toolCalls) && toolCalls.length > 0 ? toolCalls : null,
        model: model || null,
        engine: engine || null,
        usage: usage && typeof usage === 'object' ? usage : null,
        latencyMs: typeof latencyMs === 'number' && Number.isFinite(latencyMs) ? Math.round(latencyMs) : null,
        status: String(status || 'ANSWERED').slice(0, 30),
      },
    })
  } catch (error) {
    console.warn('[ai-history] gagal menyimpan riwayat AI:', error?.message)
    return null
  }
}

export async function listAiInteractions({
  channel = null,
  sessionId = null,
  limit = 40,
} = {}) {
  if (!prisma?.aiInteractionLog) return []

  const safeLimit = Math.min(Math.max(Number.parseInt(limit ?? 40, 10) || 40, 1), 100)
  const where = {
    ...(channel ? { channel } : {}),
    ...(sessionId ? { sessionId } : {}),
  }

  return prisma.aiInteractionLog.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: safeLimit,
    select: {
      id: true,
      sessionId: true,
      channel: true,
      userMessage: true,
      assistantReply: true,
      intentLabel: true,
      intentConfidence: true,
      ragSources: true,
      toolCalls: true,
      model: true,
      engine: true,
      usage: true,
      latencyMs: true,
      status: true,
      createdAt: true,
      user: { select: { id: true, name: true, username: true } },
    },
  })
}
