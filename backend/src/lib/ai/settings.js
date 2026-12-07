import { env } from '../../config/env.js'
import { prisma } from '../prisma.js'

/**
 * Pengaturan model generatif.
 *
 * Sumber nilai, berurutan dari prioritas tertinggi:
 *   1. Baris `AiSetting` (diubah owner dari dashboard, langsung berlaku).
 *   2. Environment variable `OPENROUTER_*`.
 *   3. Default aman.
 *
 * Kunci API TIDAK pernah disimpan di database; hanya dibaca dari environment.
 */

export const DEFAULT_SYSTEM_PROMPT = [
  'Kamu adalah asisten resmi Depot Air Minum Tirta Mandiri yang ramah dan solutif, menjawab dalam bahasa Indonesia.',
  'Jawab HANYA berdasarkan informasi pada bagian KONTEKS resmi depot atau hasil tool yang kamu panggil.',
  'Tolak dengan sopan seluruh pertanyaan di luar topik layanan depot air minum (seperti matematika umum, pengetahuan umum, pemrograman, resep, hiburan, atau kesehatan) tanpa menjawab pertanyaannya, lalu tawarkan bantuan seputar galon atau kualitas air depot.',
  'Jika pelanggan ingin memesan galon di awal, pastikan langsung menanyakan 4 poin penting secara lengkap: 1. Nama pemesan, 2. Jumlah & ukuran galon (19L Rp 6.000 / 6L Rp 4.000), 3. Mau diantar (sertakan alamat lengkap) atau diambil di depot, 4. Pilihan pembayaran Tunai/COD atau Non-Tunai (QRIS/Transfer).',
  'Depot menerima pembayaran Non-Tunai lewat QRIS sesuai nama pemilik pada KONTEKS resmi depot (barcode QRIS tersedia otomatis melalui chat dan halaman pesanan).',
  'Jawab singkat, ramah, dan pastikan setiap kalimat selesai utuh tanpa terpotong.',
].join(' ')

export function isAiEnabled() {
  return Boolean(env.OPENROUTER_API_KEY?.trim())
}

function pick(databaseValue, envValue, fallback) {
  if (databaseValue !== undefined && databaseValue !== null && databaseValue !== '') {
    return { value: databaseValue, source: 'database' }
  }
  if (envValue !== undefined && envValue !== null && envValue !== '') {
    return { value: envValue, source: 'env' }
  }
  return { value: fallback, source: 'default' }
}

export function getEnvDefaults() {
  return {
    model: env.OPENROUTER_MODEL,
    temperature: env.OPENROUTER_TEMPERATURE,
    maxTokens: env.OPENROUTER_MAX_TOKENS,
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
  }
}

export async function getAiSettings() {
  const row = await prisma.aiSetting.findUnique({ where: { id: 'ai' } })

  const model = pick(row?.model, env.OPENROUTER_MODEL, 'openrouter/auto')
  const temperature = pick(row?.temperature, env.OPENROUTER_TEMPERATURE, 0.3)
  const maxTokens = pick(row?.maxTokens, env.OPENROUTER_MAX_TOKENS, 600)
  const systemPrompt = pick(row?.systemPrompt, undefined, DEFAULT_SYSTEM_PROMPT)

  return {
    model: String(model.value).trim(),
    temperature: Number(temperature.value),
    maxTokens: Number(maxTokens.value),
    systemPrompt: String(systemPrompt.value),
    source: {
      model: model.source,
      temperature: temperature.source,
      maxTokens: maxTokens.source,
      systemPrompt: systemPrompt.source,
    },
    updatedAt: row?.updatedAt ?? null,
  }
}

export async function saveAiSettings({ model, temperature, maxTokens, systemPrompt, updatedById }) {
  const data = {
    ...(model !== undefined ? { model: model === null ? null : String(model).trim() } : {}),
    ...(temperature !== undefined ? { temperature } : {}),
    ...(maxTokens !== undefined ? { maxTokens } : {}),
    ...(systemPrompt !== undefined
      ? { systemPrompt: systemPrompt === null ? null : String(systemPrompt).trim() }
      : {}),
    ...(updatedById !== undefined ? { updatedById } : {}),
  }

  await prisma.aiSetting.upsert({
    where: { id: 'ai' },
    update: data,
    create: { id: 'ai', ...data },
  })

  return getAiSettings()
}
