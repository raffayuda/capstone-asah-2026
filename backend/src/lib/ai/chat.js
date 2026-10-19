import { ApiError } from '../errors.js'
import { classifyMessage } from './classifier.js'
import { buildKnowledgeContext, loadKnowledgeBase } from './knowledge.js'
import { chatCompletion } from './openrouter.js'
import { getAiSettings, isAiEnabled } from './settings.js'

/**
 * Orkestrasi chatbot:
 *   1. (opsional) klasifikasi maksud pesan lewat layanan FastAPI,
 *   2. ambil konteks resmi dari database sesuai label,
 *   3. susun prompt dan panggil model generatif OpenRouter.
 *
 * Jika layanan klasifikasi tidak tersedia, alur tetap berjalan memakai seluruh
 * konteks profil. Jika confidence rendah, chatbot meminta klarifikasi lebih dulu
 * sehingga tidak mengarang jawaban.
 */

const MAX_HISTORY_MESSAGES = 8
const MAX_HISTORY_CHARS = 800

const CLARIFY_REPLY = [
  'Maaf, saya belum yakin memahami maksud pertanyaan Anda.',
  'Boleh diperjelas? Contoh pertanyaan yang bisa saya bantu:',
  '• "Berapa harga galon isi ulang?"',
  '• "Depot buka sampai jam berapa?"',
  '• "Alamat depot di mana?"',
].join('\n')

function sanitizeHistory(history) {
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
    .map((entry) => ({
      role: entry.role,
      content: entry.content.trim().slice(0, MAX_HISTORY_CHARS),
    }))
}

export async function respondToMessage({ text, history, classification: providedClassification }) {
  if (!isAiEnabled()) {
    throw new ApiError(
      503,
      'AI_NOT_CONFIGURED',
      'Model generatif belum dikonfigurasi. Isi OPENROUTER_API_KEY di environment backend.',
    )
  }

  const settings = await getAiSettings()
  // Pemanggil (mis. bot WhatsApp) boleh menyerahkan hasil klasifikasi yang sudah
  // ada agar tidak memanggil layanan klasifikasi dua kali.
  const classification = providedClassification ?? (await classifyMessage(text))

  if (classification.available && classification.needsClarification) {
    return {
      reply: CLARIFY_REPLY,
      status: 'clarification',
      classification,
      model: null,
      knowledgeSources: [],
      usage: null,
    }
  }

  const knowledge = await loadKnowledgeBase()
  const context = buildKnowledgeContext({
    label: classification.available ? classification.label : null,
    message: text,
    knowledge,
  })

  const messages = [
    { role: 'system', content: `${settings.systemPrompt}\n\nKONTEKS:\n${context.text}` },
    ...sanitizeHistory(history),
    { role: 'user', content: text },
  ]

  const result = await chatCompletion({
    model: settings.model,
    messages,
    temperature: settings.temperature,
    maxTokens: settings.maxTokens,
  })

  return {
    reply: result.content,
    status: 'answered',
    classification,
    model: result.model,
    knowledgeSources: context.sources,
    usage: result.usage,
  }
}
