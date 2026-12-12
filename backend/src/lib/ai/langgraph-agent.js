import { AIMessage, HumanMessage, SystemMessage, ToolMessage } from '@langchain/core/messages'
import { isStructuredTool } from '@langchain/core/tools'
import { Annotation, END, START, StateGraph, messagesStateReducer } from '@langchain/langgraph'

import { env } from '../../config/env.js'
import { getPublicQrisImageUrl, normalizeQrisMerchantName } from '../qris.js'
import { ApiError } from '../errors.js'
import { classifyMessage } from './classifier.js'
import { buildKnowledgeContext, loadKnowledgeBase } from './knowledge.js'
import { retrieveRagContext } from './rag.js'
import {
  cleanResponseText,
  createOpenRouterChatModel,
  getUpstreamHttpStatus,
  mapOpenRouterError,
} from './openrouter.js'
import { getAiSettings, isAiEnabled } from './settings.js'
import { createDepotLangChainTools } from './tools.js'

/**
 * Orkestrasi agen percakapan berbasis LangGraph (`StateGraph`).
 *
 * Graf alur depot:
 *   START -> prepare_context -> agent <-> tools -> END
 *
 * Setiap permintaan berjalan terisolasi dalam instance graf stateful dengan
 * kontrol batas langkah (recursion/step budget) dan fallback model otomatis.
 */

const MAX_HISTORY_MESSAGES = 8
const MAX_HISTORY_CHARS = 800
const FALLBACK_MODEL = 'openrouter/free'

const AgentGraphState = Annotation.Root({
  messages: Annotation({
    reducer: messagesStateReducer,
    default: () => [],
  }),
  stepCount: Annotation({
    reducer: (_, next) => next,
    default: () => 0,
  }),
  toolsSupported: Annotation({
    reducer: (_, next) => next,
    default: () => true,
  }),
  executedTools: Annotation({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),
  classification: Annotation({
    reducer: (_, next) => next,
    default: () => null,
  }),
  knowledgeSources: Annotation({
    reducer: (_, next) => next,
    default: () => [],
  }),
  ragInfo: Annotation({
    reducer: (_, next) => next,
    default: () => null,
  }),
  model: Annotation({
    reducer: (_, next) => next,
    default: () => null,
  }),
  finishReason: Annotation({
    reducer: (_, next) => next,
    default: () => null,
  }),
  usage: Annotation({
    reducer: (_, next) => next,
    default: () => null,
  }),
  reply: Annotation({
    reducer: (_, next) => next,
    default: () => null,
  }),
})

export function sanitizeHistory(history) {
  if (!Array.isArray(history)) return []

  return history
    .filter(
      (entry) =>
        entry &&
        (entry.role === 'user' || entry.role === 'assistant') &&
        typeof entry.content === 'string' &&
        entry.content.trim().length > 0,
    )
    .slice(-MAX_HISTORY_MESSAGES)
    .map((entry) =>
      entry.role === 'user'
        ? new HumanMessage(entry.content.trim().slice(0, MAX_HISTORY_CHARS))
        : new AIMessage(entry.content.trim().slice(0, MAX_HISTORY_CHARS)),
    )
}

function toLangChainMessages(rawMessages) {
  if (!Array.isArray(rawMessages)) return []

  return rawMessages.map((msg) => {
    if (msg?._getType) return msg
    const role = msg?.role
    if (role === 'system') return new SystemMessage(msg.content ?? '')
    if (role === 'assistant') {
      const toolCalls = Array.isArray(msg.tool_calls)
        ? msg.tool_calls.map((tc) => ({
            id: tc.id,
            name: tc.function?.name || tc.name,
            args: parseToolArgs(tc.function?.arguments ?? tc.args),
          }))
        : undefined
      return new AIMessage({
        content: msg.content ?? '',
        ...(toolCalls?.length ? { tool_calls: toolCalls } : {}),
      })
    }
    if (role === 'tool') {
      return new ToolMessage({
        content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content ?? ''),
        tool_call_id: msg.tool_call_id,
        name: msg.name,
      })
    }
    return new HumanMessage(msg?.content ?? '')
  })
}

function parseToolArgs(raw) {
  if (!raw) return {}
  if (typeof raw === 'object') return raw
  try {
    return JSON.parse(String(raw))
  } catch {
    return {}
  }
}

function extractMessageText(aiMessage) {
  if (!aiMessage) return ''
  if (typeof aiMessage.content === 'string' && aiMessage.content.trim()) {
    return aiMessage.content
  }
  if (Array.isArray(aiMessage.content)) {
    const joined = aiMessage.content
      .map((part) => (typeof part === 'string' ? part : part?.text || ''))
      .join('')
      .trim()
    if (joined) return joined
  }
  const reasoning =
    aiMessage.additional_kwargs?.reasoning_content ||
    aiMessage.additional_kwargs?.reasoning
  return typeof reasoning === 'string' ? reasoning : ''
}

function extractUsage(aiMessage) {
  const um = aiMessage?.usage_metadata
  if (um && (um.input_tokens != null || um.output_tokens != null || um.total_tokens != null)) {
    return {
      promptTokens: um.input_tokens ?? null,
      completionTokens: um.output_tokens ?? null,
      totalTokens: um.total_tokens ?? null,
    }
  }
  const tokenUsage = aiMessage?.response_metadata?.tokenUsage
  if (tokenUsage) {
    return {
      promptTokens: tokenUsage.promptTokens ?? null,
      completionTokens: tokenUsage.completionTokens ?? null,
      totalTokens: tokenUsage.totalTokens ?? null,
    }
  }
  return null
}

function buildSystemPrompt({ basePrompt, contextText, profile, classification, channel, senderPhone }) {
  const qrisMerchantName = normalizeQrisMerchantName(profile?.qrisMerchantName)
  const qrisVersion = profile?.qrisUpdatedAt ? new Date(profile.qrisUpdatedAt).getTime() : null
  const qrisImageUrl = getPublicQrisImageUrl({
    version: Number.isFinite(qrisVersion) ? qrisVersion : null,
  })
  const isComplaint = classification?.available && classification?.label === 'keluhan'
  const intentRoutingGuide = isComplaint
    ? '\nROUTING INTENT KELUHAN: Pelanggan sedang menyampaikan keluhan/masalah. Sampaikan empati, gunakan informasi garansi/kebijakan pada konteks RAG bila ada, dan arahkan agar menghubungi kontak admin/pemilik depot agar segera ditindaklanjuti.'
    : ''
  const phoneNote =
    channel === 'TELEGRAM' && !senderPhone
      ? '\n- CATATAN PENTING TELEGRAM: Nomor HP/WhatsApp pelanggan BELUM tersimpan. WAJIB tanyakan dan pastikan pelanggan menuliskan atau membagikan nomor HP/WhatsApp sebelum memanggil `create_order_draft`.'
      : ''

  return [
    basePrompt || 'Kamu adalah asisten resmi Depot Air Minum Tirta Mandiri yang ramah dan solutif.',
    '\nKONTEKS RESMI DEPOT:\n' + contextText,
    intentRoutingGuide,
    '\nKEMAMPUAN TOOL AGENTIC (LANGGRAPH):',
    '- Kamu dibekali tools (`get_depot_catalog`, `get_water_quality_status`, `check_order_status`, dan `create_order_draft`).',
    '- Gunakan tool saat pelanggan menanyakan harga terbaru, status kualitas air/filter, melacak status pesanan, atau ingin langsung membuat pesanan ketika datanya lengkap.',
    '\nPANDUAN INTERAKSI CERDAS & RINGKAS:',
    '- Jawab dalam bahasa Indonesia yang ramah, sopan, dan ringkas (maksimal 3-4 kalimat). Pastikan seluruh kalimat selesai utuh dan TIDAK TERPOTONG.',
    '- BATASAN TOPIK KETAT (OUT-OF-CONTEXT): Tolak dengan sopan SEMUA pertanyaan di luar layanan Depot Air Minum Tirta Mandiri (termasuk berhitung/matematika umum, ibu kota/geografi, politik, pemrograman, resep masakan, olahraga, hiburan, terjemahan umum, atau resep obat) TANPA memberikan jawaban faktual atas pertanyaan luar konteks tersebut, lalu arahkan kembali ke layanan depot.',
    '- Tanggapi sapaan santai ("halo", "pagi", "siang", "min", dsb.) dengan ramah dan tawarkan bantuan terkait depot air.',
    '- JIKA PELANGGAN INGIN MEMESAN GALON di awal tapi data belum lengkap, LANGSUNG TANYAKAN POIN YANG MASIH KURANG:',
    '  1. Atas nama siapa pemesanannya?',
    '  2. Berapa galon dan ukuran berapa?',
    '  3. Mau diantar ke rumah (sebutkan alamat lengkap) atau diambil langsung di depot?',
    '  4. Mau bayar Tunai (COD / cash saat sampai) atau Non-Tunai (QRIS / Transfer)?',
    '  5. Nomor HP / WhatsApp aktif yang bisa dihubungi?',
    phoneNote,
    '- JIKA PELANGGAN SUDAH MENJAWAB SEBAGIAN DATA:',
    '  * Tanyakan HANYA informasi yang masih kurang secara santai dan spesifik.',
    '  * JANGAN mengulang pertanyaan yang sudah dijawab.',
    '  * JANGAN mengucapkan terima kasih seolah pesanan sudah selesai tercatat sebelum `create_order_draft` berhasil dipanggil.',
    '- JIKA PELANGGAN MEMILIH ATAU BERTANYA NON-TUNAI / QRIS:',
    `  * Jelaskan bahwa depot menerima QRIS atas nama ${qrisMerchantName}.`,
    `  * Berikan tautan langsung untuk melihat barcode QRIS: ${qrisImageUrl}`,
    '  * Setelah transfer, minta pelanggan mengirimkan foto bukti transfer ke chat ini.',
  ]
    .filter(Boolean)
    .join('\n')
}

function createAgentNode({ targetModel, temperature, maxTokens, tools, maxSteps }) {
  return async (state) => {
    const llm = createOpenRouterChatModel({ model: targetModel, temperature, maxTokens })
    const hasTools = Array.isArray(tools) && tools.length > 0
    const isFinalBudgetStep = state.stepCount >= maxSteps - 1
    let toolsSupported = state.toolsSupported
    const canUseTools = Boolean(hasTools && toolsSupported && !isFinalBudgetStep)

    let response
    try {
      const runnable = canUseTools ? llm.bindTools(tools) : llm
      response = await runnable.invoke(state.messages)
    } catch (error) {
      const status = getUpstreamHttpStatus(error)
      if (canUseTools && [400, 404, 502].includes(status)) {
        toolsSupported = false
        try {
          response = await llm.invoke(state.messages)
        } catch (retryError) {
          throw mapOpenRouterError(retryError)
        }
      } else {
        throw mapOpenRouterError(error)
      }
    }

    const toolCalls = Array.isArray(response?.tool_calls) ? response.tool_calls : []
    const willCallTools = toolsSupported && !isFinalBudgetStep && toolCalls.length > 0
    const modelName = response?.response_metadata?.model_name ?? targetModel
    const finishReason = response?.response_metadata?.finish_reason ?? null
    const usage = extractUsage(response)

    if (willCallTools) {
      return {
        messages: [response],
        stepCount: state.stepCount + 1,
        toolsSupported,
        model: modelName,
        finishReason,
        usage,
      }
    }

    const rawText = extractMessageText(response)
    if (!rawText || typeof rawText !== 'string' || !rawText.trim()) {
      throw new ApiError(
        502,
        'AI_EMPTY_RESPONSE',
        'Model generatif tidak mengembalikan jawaban. Coba lagi atau ganti model.',
      )
    }

    return {
      messages: [response],
      stepCount: state.stepCount + 1,
      toolsSupported,
      reply: cleanResponseText(rawText),
      model: modelName,
      finishReason,
      usage,
    }
  }
}

function createToolsNode({ tools, onToolCall }) {
  const structuredByName = new Map()
  if (Array.isArray(tools)) {
    for (const item of tools) {
      if (isStructuredTool(item)) {
        structuredByName.set(item.name, item)
      }
    }
  }

  return async (state) => {
    const lastMessage = state.messages[state.messages.length - 1]
    const toolCalls = Array.isArray(lastMessage?.tool_calls) ? lastMessage.tool_calls : []
    const toolMessages = []
    const toolAudit = []

    for (const tc of toolCalls) {
      const fnName = tc?.name
      const fnArgs = parseToolArgs(tc?.args)
      const structuredTool = structuredByName.get(fnName)

      let rawResultString
      let ok = true

      if (structuredTool) {
        try {
          rawResultString = await structuredTool.invoke(fnArgs)
          const parsed = parseToolArgs(rawResultString)
          ok = parsed?.ok !== false
        } catch (err) {
          ok = false
          rawResultString = JSON.stringify({
            ok: false,
            error: err?.message || `Gagal menjalankan tool ${fnName}.`,
          })
        }
      } else if (typeof onToolCall === 'function') {
        const resultObj = await onToolCall(fnName, fnArgs)
        ok = resultObj?.ok !== false
        rawResultString = typeof resultObj === 'string' ? resultObj : JSON.stringify(resultObj)
      } else {
        ok = false
        rawResultString = JSON.stringify({ ok: false, error: `Tool '${fnName}' tidak tersedia.` })
      }

      toolAudit.push({ name: fnName, ok })
      toolMessages.push(
        new ToolMessage({
          tool_call_id: tc.id || `call_${fnName}`,
          name: fnName,
          content: rawResultString,
        }),
      )
    }

    return {
      messages: toolMessages,
      executedTools: toolAudit,
    }
  }
}

function routeAfterAgent(maxSteps) {
  return (state) => {
    if (state.reply !== null) return END
    const lastMessage = state.messages[state.messages.length - 1]
    const toolCalls = Array.isArray(lastMessage?.tool_calls) ? lastMessage.tool_calls : []
    if (state.toolsSupported && state.stepCount < maxSteps && toolCalls.length > 0) {
      return 'tools'
    }
    return END
  }
}

async function runWithModelFallback({ primaryModel, runForModel }) {
  const effectivePrimary = primaryModel || env.OPENROUTER_MODEL || FALLBACK_MODEL

  try {
    return await runForModel(effectivePrimary)
  } catch (error) {
    if (effectivePrimary !== FALLBACK_MODEL) {
      console.warn(
        `[langgraph] model ${effectivePrimary} gagal (${error.message}), mencoba fallback ke ${FALLBACK_MODEL}...`,
      )
      try {
        return await runForModel(FALLBACK_MODEL)
      } catch (fallbackError) {
        console.error(
          `[langgraph] model fallback ${FALLBACK_MODEL} juga gagal:`,
          fallbackError.message,
        )
      }
    }
    throw error
  }
}

/**
 * Menjalankan loop reasoning + tool-calling terstruktur menggunakan LangGraph StateGraph.
 * Dipakai langsung oleh `openrouter.js#chatCompletion` dan kompatibel dengan test suite.
 */
export async function runLangGraphReasoningLoop({
  model,
  messages,
  temperature,
  maxTokens,
  tools = null,
  onToolCall = null,
  maxSteps = 4,
}) {
  if (!isAiEnabled()) {
    throw new ApiError(
      503,
      'AI_NOT_CONFIGURED',
      'Model generatif belum dikonfigurasi. Isi OPENROUTER_API_KEY di environment backend.',
    )
  }

  const lcMessages = toLangChainMessages(messages)
  const hasTools = Array.isArray(tools) && tools.length > 0

  return runWithModelFallback({
    primaryModel: model,
    runForModel: async (targetModel) => {
      const graph = new StateGraph(AgentGraphState)
        .addNode('agent', createAgentNode({ targetModel, temperature, maxTokens, tools, maxSteps }))
        .addNode('tools', createToolsNode({ tools, onToolCall }))
        .addEdge(START, 'agent')
        .addConditionalEdges('agent', routeAfterAgent(maxSteps), {
          tools: 'tools',
          [END]: END,
        })
        .addEdge('tools', 'agent')
        .compile({ name: 'OpenRouterReasoningGraph' })

      const finalState = await graph.invoke(
        {
          messages: lcMessages,
          stepCount: 0,
          toolsSupported: hasTools && (typeof onToolCall === 'function' || tools.every(isStructuredTool)),
          executedTools: [],
          reply: null,
        },
        { recursionLimit: maxSteps * 2 + 6 },
      )

      return {
        content: finalState.reply,
        model: finalState.model ?? targetModel,
        finishReason: finalState.finishReason ?? null,
        toolCalls: finalState.executedTools ?? [],
        usage: finalState.usage ?? null,
        engine: 'langgraph',
      }
    },
  })
}

/**
 * Orkestrasi end-to-end chatbot depot menggunakan graf multi-node LangGraph:
 * `START -> prepare_context -> agent <-> tools -> END`
 */
export async function runDepotAgentGraph({
  text,
  history,
  classification: providedClassification,
  agentInput = {},
  maxSteps = 4,
}) {
  if (!isAiEnabled()) {
    throw new ApiError(
      503,
      'AI_NOT_CONFIGURED',
      'Model generatif belum dikonfigurasi. Isi OPENROUTER_API_KEY di environment backend.',
    )
  }

  const settings = await getAiSettings()
  const agentContext = {
    channel: agentInput.channel || 'WEB',
    senderPhone: agentInput.senderPhone || null,
    chatId: agentInput.chatId || null,
    contactName: agentInput.contactName || null,
    isStaff: Boolean(agentInput.isStaff),
    existingOrder: agentInput.existingOrder || null,
    createdOrder: null,
  }

  const allowOrderCreation = agentInput.allowOrderCreation ?? true
  const lcTools = createDepotLangChainTools(agentContext, { allowOrderCreation })

  // Cache hasil prepare_context agar fallback model tidak memanggil classifier/DB dua kali.
  let cachedPrepared = null

  async function prepareContextNode() {
    if (cachedPrepared) return cachedPrepared

    const classification = providedClassification ?? (await classifyMessage(text))
    const activeLabel = classification.available ? classification.label : null
    const knowledge = await loadKnowledgeBase()
    const [knowledgeContext, ragResult] = await Promise.all([
      Promise.resolve(
        buildKnowledgeContext({
          label: activeLabel,
          message: text,
          knowledge,
        }),
      ),
      retrieveRagContext({
        query: text,
        label: activeLabel,
        knowledge,
      }),
    ])

    const fullContextText = ragResult.usedRag
      ? `${knowledgeContext.text}\n\nKONTEKS RAG VEKTOR (${ragResult.backend.toUpperCase()}):\n${ragResult.text}`
      : knowledgeContext.text

    const systemInstruction = buildSystemPrompt({
      basePrompt: settings.systemPrompt,
      contextText: fullContextText,
      profile: knowledge.profile,
      classification,
      channel: agentContext.channel,
      senderPhone: agentContext.senderPhone,
    })

    cachedPrepared = {
      messages: [
        new SystemMessage(systemInstruction),
        ...sanitizeHistory(history),
        new HumanMessage(text),
      ],
      classification,
      knowledgeSources: [...knowledgeContext.sources, ...ragResult.sources],
      ragInfo: {
        usedRag: ragResult.usedRag,
        backend: ragResult.backend,
        embeddingModel: ragResult.embeddingModel ?? null,
        matchCount: ragResult.matches.length,
        matches: ragResult.matches,
      },
    }
    return cachedPrepared
  }

  return runWithModelFallback({
    primaryModel: settings.model,
    runForModel: async (targetModel) => {
      agentContext.createdOrder = null

      const depotGraph = new StateGraph(AgentGraphState)
        .addNode('prepare_context', prepareContextNode)
        .addNode(
          'agent',
          createAgentNode({
            targetModel,
            temperature: settings.temperature,
            maxTokens: settings.maxTokens,
            tools: lcTools,
            maxSteps,
          }),
        )
        .addNode('tools', createToolsNode({ tools: lcTools }))
        .addEdge(START, 'prepare_context')
        .addEdge('prepare_context', 'agent')
        .addConditionalEdges('agent', routeAfterAgent(maxSteps), {
          tools: 'tools',
          [END]: END,
        })
        .addEdge('tools', 'agent')
        .compile({ name: 'TirtaMandiriDepotAgent' })

      const finalState = await depotGraph.invoke(
        {
          messages: [],
          stepCount: 0,
          toolsSupported: lcTools.length > 0,
          executedTools: [],
          reply: null,
        },
        { recursionLimit: maxSteps * 2 + 6 },
      )

      return {
        reply: finalState.reply,
        status: 'answered',
        classification: finalState.classification,
        knowledgeSources: finalState.knowledgeSources ?? [],
        rag: finalState.ragInfo ?? null,
        toolCalls: finalState.executedTools ?? [],
        createdOrder: agentContext.createdOrder ?? null,
        model: finalState.model ?? targetModel,
        usage: finalState.usage ?? null,
        engine: 'langgraph',
      }
    },
  })
}
