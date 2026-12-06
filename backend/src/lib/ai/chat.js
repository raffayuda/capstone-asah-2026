import { env } from '../../config/env.js'
import { getPublicQrisImageUrl, normalizeQrisMerchantName } from '../qris.js'
import { ApiError } from '../errors.js'
import { classifyMessage } from './classifier.js'
import { buildKnowledgeContext, loadKnowledgeBase } from './knowledge.js'
import { chatCompletion } from './openrouter.js'
import { getAiSettings, isAiEnabled } from './settings.js'
import { executeAgentTool, getAgentTools } from './tools.js'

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

export async function respondToMessage({
  text,
  history,
  classification: providedClassification,
  context: agentInput = {},
}) {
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

  const knowledge = await loadKnowledgeBase()
  const context = buildKnowledgeContext({
    label: classification.available ? classification.label : null,
    message: text,
    knowledge,
  })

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
  const tools = getAgentTools({ allowOrderCreation })

  const qrisMerchantName = normalizeQrisMerchantName(knowledge.profile?.qrisMerchantName)
  const qrisVersion = knowledge.profile?.qrisUpdatedAt
    ? new Date(knowledge.profile.qrisUpdatedAt).getTime()
    : null
  const qrisImageUrl = getPublicQrisImageUrl({
    version: Number.isFinite(qrisVersion) ? qrisVersion : null,
  })

  const basePrompt = settings.systemPrompt || 'Kamu adalah asisten resmi Depot Air Minum Tirta Mandiri yang ramah dan solutif.'
  const systemInstruction = [
    basePrompt,
    '\nKONTEKS RESMI DEPOT:\n' + context.text,
    '\nKEMAMPUAN TOOL AGENTIC:',
    '- Kamu dibekali tools (`get_depot_catalog`, `get_water_quality_status`, `estimate_delivery_eta`, `check_order_status`, dan `create_order_draft`).',
    '- Gunakan tool saat pelanggan menanyakan harga terbaru, status kualitas air/filter, estimasi waktu pengantaran (ETA), melacak status pesanan, atau ingin langsung membuat pesanan ketika datanya lengkap.',
    '\nPANDUAN INTERAKSI CERDAS & RINGKAS:',
    '- Jawab dalam bahasa Indonesia yang ramah, sopan, dan ringkas (maksimal 3-4 kalimat). Pastikan seluruh kalimat selesai utuh dan TIDAK TERPOTONG.',
    '- Tanggapi sapaan santai ("halo", "pagi", "siang", "min", dsb.) dengan ramah dan tawarkan bantuan terkait depot air.',
    '- JIKA PELANGGAN INGIN MEMESAN GALON di awal tapi data belum lengkap, LANGSUNG TANYAKAN POIN YANG MASIH KURANG:',
    '  1. Atas nama siapa pemesanannya? (dan nomor HP/WA jika belum diketahui)',
    '  2. Berapa galon dan ukuran berapa?',
    '  3. Mau diantar ke rumah (sebutkan alamat lengkap) atau diambil langsung di depot?',
    '  4. Mau bayar Tunai (COD / cash saat sampai) atau Non-Tunai (QRIS / Transfer)?',
    '- JIKA PELANGGAN SUDAH MENJAWAB SEBAGIAN DATA:',
    '  * Tanyakan HANYA informasi yang masih kurang secara santai dan spesifik.',
    '  * JANGAN mengulang pertanyaan yang sudah dijawab.',
    '  * JANGAN mengucapkan terima kasih seolah pesanan sudah selesai tercatat sebelum `create_order_draft` berhasil dipanggil.',
    '- JIKA PELANGGAN MEMILIH ATAU BERTANYA NON-TUNAI / QRIS:',
    `  * Jelaskan bahwa depot menerima QRIS atas nama ${qrisMerchantName}.`,
    `  * Berikan tautan langsung untuk melihat barcode QRIS: ${qrisImageUrl}`,
    '  * Setelah transfer, minta pelanggan mengirimkan foto bukti transfer ke chat ini.',
  ].join('\n')

  const messages = [
    { role: 'system', content: systemInstruction },
    ...sanitizeHistory(history),
    { role: 'user', content: text },
  ]

  const result = await chatCompletion({
    model: settings.model,
    messages,
    temperature: settings.temperature,
    maxTokens: settings.maxTokens,
    tools,
    onToolCall: (name, args) => executeAgentTool(name, args, agentContext),
  })

  return {
    reply: result.content,
    status: 'answered',
    classification,
    model: result.model,
    knowledgeSources: context.sources,
    toolCalls: result.toolCalls ?? [],
    createdOrder: agentContext.createdOrder ?? null,
    usage: result.usage,
  }
}
