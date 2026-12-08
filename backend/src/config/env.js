import 'dotenv/config'

import { z } from 'zod'

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(20, 'DATABASE_URL wajib diisi'),
  BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET minimal 32 karakter'),
  BETTER_AUTH_URL: z.string().url().default('http://localhost:4000'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  SEED_OWNER_EMAIL: z.string().email().default('owner@depot.local'),
  SEED_OWNER_PASSWORD: z.string().min(8).default('owner12345'),
  SEED_OWNER_NAME: z.string().default('Pemilik Depot'),
  SEED_OWNER_USERNAME: z.string().default('owner'),
  SEED_STAFF_EMAIL: z.string().email().default('kasir@depot.local'),
  SEED_STAFF_PASSWORD: z.string().min(8).default('kasir12345'),
  SEED_STAFF_NAME: z.string().default('Petugas Kasir'),
  SEED_STAFF_USERNAME: z.string().default('kasir'),
  SEED_DEMO_DATA: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  PROOF_STORAGE_DIR: z.string().default('./storage/proofs'),
  MAX_PROOF_SIZE_BYTES: z.coerce.number().int().positive().default(5 * 1024 * 1024),

  // Layanan klasifikasi pesan (FastAPI, tahap pra-generatif).
  AI_SERVICE_URL: z.string().optional(),
  CLASSIFIER_TIMEOUT_MS: z.coerce.number().int().positive().default(4000),

  // Layanan ML Depot (ETA pengantaran & prediksi kualitas air).
  ML_SERVICE_URL: z.string().optional(),
  ML_TIMEOUT_MS: z.coerce.number().int().positive().default(6000),
  WATER_MEDIA_DIR: z.string().default('./storage/water-checks'),

  // Penyedia model generatif: OpenRouter (fleksibel ganti model).
  // OPENROUTER_MODEL dapat diisi ID model apa pun dari OpenRouter (copas dari
  // halaman model), atau ditimpa lewat pengaturan owner di dashboard.
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_BASE_URL: z.string().url().default('https://openrouter.ai/api/v1'),
  OPENROUTER_MODEL: z.string().default('openrouter/auto'),
  OPENROUTER_VISION_MODEL: z.string().optional(),
  OPENROUTER_EMBEDDING_MODEL: z.string().default('nvidia/nemotron-3.5-embed-1b:free'),
  RAG_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  RAG_TOP_K: z.coerce.number().int().min(1).max(10).default(4),
  RAG_TIMEOUT_MS: z.coerce.number().int().positive().default(6000),
  OPENROUTER_TEMPERATURE: z.coerce.number().min(0).max(2).default(0.3),
  OPENROUTER_MAX_TOKENS: z.coerce.number().int().positive().max(8000).default(600),
  OPENROUTER_TIMEOUT_MS: z.coerce.number().int().positive().default(20000),
  OPENROUTER_APP_NAME: z.string().default('Depot Air Minum Tirta Mandiri'),
  OPENROUTER_APP_URL: z.string().optional(),

  // Pembatasan rate untuk chatbot publik (per IP).
  PUBLIC_CHAT_RATE_LIMIT: z.coerce.number().int().positive().default(20),
  PUBLIC_CHAT_RATE_WINDOW_MS: z.coerce.number().int().positive().default(60_000),

  // --- Pesanan publik (web) ---
  // Ongkos kirim tetap per pesanan antar. Diambil dari server agar klien tidak
  // bisa menentukan biaya sendiri.
  ORDER_DELIVERY_FEE: z.coerce.number().int().min(0).default(5000),
  // Batas jadwal antar yang boleh dipilih pelanggan (hari ke depan).
  ORDER_MAX_DAYS_AHEAD: z.coerce.number().int().min(1).max(90).default(14),
  PUBLIC_ORDER_RATE_LIMIT: z.coerce.number().int().positive().default(8),
  PUBLIC_ORDER_RATE_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  PUBLIC_PROOF_RATE_LIMIT: z.coerce.number().int().positive().default(10),
  PUBLIC_PROOF_RATE_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  // Kirim tautan status pesanan ke WhatsApp pelanggan secara otomatis.
  // Nonaktifkan bila tidak ingin memakai kuota Fonnte untuk notifikasi.
  ORDER_NOTIFY_WHATSAPP: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),

  // --- Payment gateway (SumoPod, QRIS) ---
  // Tanpa SUMOPOD_API_KEY, tombol bayar QRIS dinonaktifkan dan pesanan tetap
  // bisa dibayar manual (tunai atau transfer + unggah bukti).
  SUMOPOD_API_KEY: z.string().optional(),
  SUMOPOD_BASE_URL: z.string().url().default('https://api-pay-sandbox.sumopod.com'),
  SUMOPOD_PAYMENT_METHOD: z.enum(['QRIS', 'QRIS_INSTANT']).default('QRIS'),
  SUMOPOD_EXPIRES_HOURS: z.coerce.number().int().min(1).max(24).default(24),
  SUMOPOD_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
  // Verifikasi webhook: token sederhana (X-Webhook-Token) atau signature Svix.
  // Isi salah satu. Bila keduanya kosong, webhook ditolak.
  SUMOPOD_WEBHOOK_TOKEN: z.string().optional(),
  SUMOPOD_WEBHOOK_SECRET: z.string().optional(),

  // --- WhatsApp (Fonnte) ---
  // Seluruh fitur WhatsApp nonaktif sampai FONNTE_TOKEN diisi.
  FONNTE_TOKEN: z.string().optional(),
  FONNTE_API_URL: z.string().url().default('https://api.fonnte.com'),
  FONNTE_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
  WA_BOT_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  // Rahasia pada URL webhook (?token=...). Fonnte belum menyediakan signature,
  // jadi ini satu-satunya cara memverifikasi pemanggil.
  WA_WEBHOOK_SECRET: z.string().optional(),
  // Bila diisi, hanya pesan dari device ini yang diproses.
  WA_DEVICE: z.string().optional(),
  // Buat draft Order otomatis ketika pesan diklasifikasikan sebagai pemesanan.
  WA_AUTO_ORDER: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  WA_HISTORY_LIMIT: z.coerce.number().int().min(0).max(20).default(6),
  // Cara menyusun balasan WhatsApp:
  //   rules -> deterministik dari data depot (cepat, gratis, tanpa LLM)
  //   ai    -> memakai OpenRouter + konteks depot
  WA_REPLY_MODE: z.enum(['rules', 'ai']).default('rules'),
  // Pengaman anti-loop: batas jumlah balasan otomatis ke satu nomor per menit.
  WA_MAX_REPLIES_PER_MINUTE: z.coerce.number().int().min(1).max(60).default(8),
  // Kirim inboxid (balasan mengutip pesan asal). Hanya berguna bila "Inbox"
  // diaktifkan pada device Fonnte; default nonaktif.
  WA_USE_INBOXID: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  WA_MEDIA_DIR: z.string().default('./storage/whatsapp'),
  WA_MEDIA_MAX_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),

  // --- Telegram Bot ---
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_API_URL: z.string().url().default('https://api.telegram.org'),
  TELEGRAM_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
  TELEGRAM_BOT_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  TELEGRAM_WEBHOOK_SECRET: z.string().optional(),
  TELEGRAM_REPLY_MODE: z.enum(['rules', 'ai']).default('rules'),
  TELEGRAM_AUTO_ORDER: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  TELEGRAM_MEDIA_DIR: z.string().default('./storage/telegram'),
  TELEGRAM_MEDIA_MAX_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
  ORDER_NOTIFY_TELEGRAM: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
})

const parsed = schema.safeParse(process.env)

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join(', ')
  throw new Error(`Konfigurasi environment tidak valid -> ${details}`)
}

export const env = parsed.data