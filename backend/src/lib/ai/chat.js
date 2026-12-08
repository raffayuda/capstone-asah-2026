import { recordAiInteraction } from './history.js'
import { runDepotAgentGraph } from './langgraph-agent.js'

/**
 * Orkestrasi chatbot berbasis LangGraph (`StateGraph`).
 *
 * Seluruh alur (klasifikasi maksud, vector RAG FAISS/DB + basis pengetahuan,
 * penalaran model OpenRouter, serta eksekusi tool agentic secara siklik)
 * dijalankan melalui graf stateful di `./langgraph-agent.js` dan dicatat
 * otomatis ke database (`AiInteractionLog`).
 */
export async function respondToMessage({
  text,
  history,
  classification: providedClassification,
  context: agentInput = {},
}) {
  const t0 = Date.now()
  const shouldPersist = agentInput?.persistLog !== false
  const channel = agentInput?.channel || 'WEB_PUBLIC'
  const sessionId = agentInput?.sessionId || null
  const userId = agentInput?.userId || null

  try {
    const result = await runDepotAgentGraph({
      text,
      history,
      classification: providedClassification,
      agentInput,
    })

    if (shouldPersist) {
      await recordAiInteraction({
        sessionId,
        channel,
        userId,
        userMessage: text,
        assistantReply: result.reply,
        intentLabel: result.classification?.available ? result.classification.label : null,
        intentConfidence: result.classification?.confidence ?? null,
        ragSources: result.rag?.matches?.length ? result.rag.matches : result.knowledgeSources,
        toolCalls: result.toolCalls,
        model: result.model,
        engine: result.rag?.usedRag ? `${result.engine}+${result.rag.backend}` : result.engine,
        usage: result.usage,
        latencyMs: Date.now() - t0,
        status: 'ANSWERED',
      })
    }

    return result
  } catch (error) {
    if (shouldPersist && error?.code !== 'AI_NOT_CONFIGURED') {
      await recordAiInteraction({
        sessionId,
        channel,
        userId,
        userMessage: text,
        assistantReply: error?.message || 'Layanan AI gagal memproses pesan.',
        intentLabel: providedClassification?.available ? providedClassification.label : null,
        intentConfidence: providedClassification?.confidence ?? null,
        engine: 'langgraph',
        latencyMs: Date.now() - t0,
        status: 'ERROR',
      })
    }
    throw error
  }
}
