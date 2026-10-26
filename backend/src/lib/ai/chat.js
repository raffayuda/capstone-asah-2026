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

  const knowledge = await loadKnowledgeBase()
  const context = buildKnowledgeContext({
    label: classification.available ? classification.label : null,
    message: text,
    knowledge,
  })

  const basePrompt = settings.systemPrompt || 'Kamu adalah asisten resmi Depot Air Minum Tirta Mandiri yang ramah dan solutif.'
  const systemInstruction = [
    basePrompt,
    '\nKONTEKS RESMI DEPOT:\n' + context.text,
    '\nPANDUAN INTERAKSI CERDAS & FLEKSIBEL:',
    '- Jawab dalam bahasa Indonesia yang ramah, santun, hangat, dan luwes (tidak kaku seperti robot).',
    '- Tanggapi sapaan atau obrolan santai (seperti "hello", "halo", "pagi", "siang", "min", "p") dengan menyapa balik dan menawarkan bantuan terkait depot air.',
    '- Jika pelanggan ingin memesan atau mengisi galon, selalu tanyakan/pastikan hal-hal berikut:',
    '  1. Atas nama siapa pemesanannya.',
    '  2. Ukuran dan jumlah galon yang diinginkan (mis. Galon 19L atau 6L).',
    '  3. Apakah ingin diantar ke rumah atau diambil langsung di depot.',
    '  4. Jika ingin diantar, mintalah alamat lengkap pengantaran.',
    '  5. Metode pembayaran: tanyakan apakah mau Tunai / COD (bayar langsung saat galon sampai atau saat diambil) atau Non-Tunai (Transfer Bank / QRIS). Beri tahu pelanggan bahwa depot menerima pembayaran QRIS atas nama RAFFA NAGOK (foto barcode QRIS akan dikirimkan oleh sistem), dan bukti transfer bisa langsung difoto dan dikirim ke chat WhatsApp ini.',
    '- Gunakan format Rupiah untuk harga resmi dari konteks (mis. Galon 19 Liter Rp 6.000, Galon 6 Liter Rp 4.000).',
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
