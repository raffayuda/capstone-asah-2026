import { runDepotAgentGraph } from './langgraph-agent.js'

/**
 * Orkestrasi chatbot berbasis LangGraph (`StateGraph`).
 *
 * Seluruh alur (klasifikasi maksud, pemuatan basis pengetahuan & QRIS dinamis,
 * penalaran model OpenRouter, serta eksekusi tool agentic secara siklik)
 * dijalankan melalui graf stateful di `./langgraph-agent.js`.
 */
export async function respondToMessage({
  text,
  history,
  classification: providedClassification,
  context: agentInput = {},
}) {
  return runDepotAgentGraph({
    text,
    history,
    classification: providedClassification,
    agentInput,
  })
}
