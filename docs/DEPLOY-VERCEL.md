# Panduan Deployment Multi-Service (Vercel + Render + Streamlit Cloud)

Proyek **Depot Air Minum Tirta Mandiri** dideploy terpisah ke tiga platform agar masing-masing komponen berjalan optimal:

| Komponen | Repo Sumber | Platform Target | URL Produksi Saat Ini |
|---|---|---|---|
| **Web Frontend + Backend Express API** | [`raffayuda/capstone-asah-2026`](https://github.com/raffayuda/capstone-asah-2026) | **Vercel** (Node.js Serverless + Static SPA) + PostgreSQL (Prisma DB) | `https://tirta-mandiri.boday.web.id` (alias: `https://capstone-asah-2026.vercel.app`) |
| **Layanan AI & Machine Learning (FastAPI)** | [`raffayuda/capstone-asah-2026-model`](https://github.com/raffayuda/capstone-asah-2026-model) (`services/message-classifier/`) | **Render** (Python 3.11 Web Service) | `https://capstone-asah-2026-model.onrender.com` |
| **Dashboard Evaluasi Data Science** | [`raffayuda/tirta-mandiri-capstone-streamlit`](https://github.com/raffayuda/tirta-mandiri-capstone-streamlit) (`streamlit-dashboard/`) | **Streamlit Community Cloud** | `https://tirta-mandiri-capstone-app-mhcmxteh7hpcbt6ev7fy6p.streamlit.app` |

---

## 1. Deployment Layanan ML FastAPI di Render (`capstone-asah-2026-model`)

1. Buat **Web Service** baru di Render dari repo `raffayuda/capstone-asah-2026-model` (konfigurasi tersedia di `render.yaml`).
2. **Build Command:**
   ```bash
   pip install -r requirements.txt && python -m src.train
   ```
   Perintah ini otomatis menginstal dependensi (`fastapi`, `scikit-learn`, `onnxruntime`, `pillow`, dll.) sekaligus melatih **3 model** (`classifier.joblib`, `water_tabular.joblib`, `water_image.joblib` di atas `models/mobilenet_v3_small.onnx`).
3. **Start Command:**
   ```bash
   uvicorn app.main:app --host 0.0.0.0 --port $PORT
   ```
4. **Health Check Path:** `/health` (akan mengembalikan `model_loaded: true` serta `depot_models_loaded` untuk `water_tabular` & `water_image` yang bernilai `true`).
5. Uji OpenAPI Swagger publik di `https://<service-render>.onrender.com/docs`.

---

## 2. Deployment Aplikasi Utama di Vercel (`capstone-asah-2026`)

Struktur monorepo yang dipakai Vercel (diatur melalui [vercel.json](../vercel.json)):
- `/api/[...route].js` — pembungkus serverless Express app (`backend/src/app.js`).
- `/frontend/` — React + Vite SPA, output `frontend/dist` disajikan sebagai static site dengan fallback SPA.
- `/backend/` — bisnis logika, Prisma schema & seed, LangGraph agent, bot Telegram & WhatsApp.

### Langkah Deploy di Vercel

1. Import repo `raffayuda/capstone-asah-2026` di Vercel dengan **Framework Preset: Other** (konfigurasi build dan rewrites dibaca otomatis dari `vercel.json`).
2. Siapkan database PostgreSQL terkelola (**Prisma Postgres** / PostgreSQL lainnya) lalu dorong skema dari mesin lokal atau CI:
   ```bash
   cd backend
   npx prisma generate
   npx prisma db push
   npm run db:seed
   ```
3. Isi **Environment Variables** di Vercel Dashboard:

| Variabel | Nilai yang Disarankan / Contoh |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | String koneksi PostgreSQL + SSL (`?sslmode=require`) |
| `BETTER_AUTH_SECRET` | String acak >= 32 karakter (`openssl rand -hex 32`) |
| `BETTER_AUTH_URL` | `https://tirta-mandiri.boday.web.id` |
| `CLIENT_ORIGIN` | `https://tirta-mandiri.boday.web.id,https://capstone-asah-2026.vercel.app` |
| `AI_SERVICE_URL` | `https://capstone-asah-2026-model.onrender.com` |
| `ML_SERVICE_URL` | `https://capstone-asah-2026-model.onrender.com` (opsional, otomatis fallback ke `AI_SERVICE_URL` bila kosong) |
| `OPENROUTER_API_KEY` | Kunci API OpenRouter untuk chatbot LangGraph & Vision AI |
| `OPENROUTER_MODEL` | Contoh: `openrouter/auto` atau model pilihan Owner di dashboard |
| `OPENROUTER_VISION_MODEL` | Contoh model vision di OpenRouter |
| `OPENROUTER_APP_URL` | `https://tirta-mandiri.boday.web.id` |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_ENABLED`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_REPLY_MODE` | Konfigurasi bot Telegram (opsional) |
| `FONNTE_TOKEN`, `WA_BOT_ENABLED`, `WA_WEBHOOK_SECRET`, `WA_REPLY_MODE` | Konfigurasi bot WhatsApp Fonnte (opsional) |
| `SUMOPOD_API_KEY`, `SUMOPOD_WEBHOOK_TOKEN`, `SUMOPOD_WEBHOOK_SECRET` | Konfigurasi payment gateway QRIS SumoPod (opsional) |
| `SEED_OWNER_*`, `SEED_STAFF_*`, `SEED_DEMO_DATA` | Kredensial akun seed awal |

4. Setelah deploy pertama selesai, pastikan `BETTER_AUTH_URL` dan `CLIENT_ORIGIN` sama persis dengan domain HTTPS final Vercel (termasuk protokol `https://` tanpa garis miring di belakang) agar cookie sesi tidak tertolak.

---

## 3. Persistensi Berkas di Vercel Serverless

- **Foto QRIS Statis Depot (Persisten di PostgreSQL):** Fitur ubah/reset foto QRIS oleh Owner menyimpan gambar sebagai Base64 Data URL pada kolom `DepotProfile.qrisImageDataUrl` di PostgreSQL. Oleh karena itu, pergantian foto QRIS oleh Owner tetap tersimpan permanen di Vercel dan langsung disajikan lewat `GET /api/public/qris.png` (dengan fallback ke `frontend/public/qris.png` bila belum dikustomisasi).
- **Lampiran Sementara (`/tmp` di Vercel):** Di lingkungan serverless (`VERCEL=1`), penyimpanan lokal `PROOF_STORAGE_DIR`, `WATER_MEDIA_DIR`, `WA_MEDIA_DIR`, dan `TELEGRAM_MEDIA_DIR` diarahkan ke direktori sementara sistem (`/tmp`). Untuk skenario produksi berskala besar jangka panjang, direktori tersebut disarankan diganti object storage eksternal (mis. S3 / Cloudflare R2 / Vercel Blob).

---

## 4. Deployment Dashboard Data Science di Streamlit Cloud (`tirta-mandiri-capstone-streamlit`)

1. Hubungkan repo `raffayuda/tirta-mandiri-capstone-streamlit` di [share.streamlit.io](https://share.streamlit.io).
2. Pilih branch `main` dan entrypoint file **`app.py`**.
3. Pastikan folder `artifacts/` pada repo tersebut berisi keempat model `.joblib`, `mobilenet_v3_small.onnx`, dataset mentah (`dataset.csv`, `Food_Delivery_Times.csv`, `water_potability.csv`, `water-images/`), serta file metrik JSON/TXT yang sudah disalin dari repo model.

---

## 5. Checklist Verifikasi Pasca-Deploy

1. Buka `https://<domain-render>/health` -> pastikan `"status": "ok"` dan semua model `"true"`.
2. Buka `https://<domain-vercel>/api/health` -> pastikan status `200` (`auth: "better-auth"`).
3. Login ke `https://<domain-vercel>/login`, cek menu **Asisten AI**, **Kualitas Air**, **Informasi Depot** (uji ganti QRIS), **Bot Telegram**, dan **Laporan** (uji ekspor Excel `.xlsx`).
4. Bila memakai Bot Telegram, buka menu **Bot Telegram** dan klik **Set Webhook** ke `https://<domain-vercel>/api/telegram/webhook`.
5. Buka dashboard Streamlit Cloud dan pastikan ke-4 tab evaluasi model serta preview gambar air bersih/kotor tampil tanpa error.
