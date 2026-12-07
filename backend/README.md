# Backend API — Depot Air Minum Tirta Mandiri

Backend REST API untuk sistem operasional, kasir, pemesanan omnichannel, asisten AI berbasis **LangGraph**, dan layanan Machine Learning **Depot Air Minum Tirta Mandiri**.

## Teknologi

- **Node.js + Express** (ES Modules)
- **PostgreSQL + Prisma ORM** (`@prisma/adapter-pg` / Prisma v7)
- **Better Auth** (autentikasi sesi cookie + RBAC `OWNER` & `STAFF`)
- **LangGraph (`@langchain/langgraph`) + LangChain OpenAI (`@langchain/openai`)** via **OpenRouter** untuk agen percakapan tool-calling
- **ExcelJS** (`exceljs`) untuk ekspor laporan multi-sheet `.xlsx`
- **Zod + Multer + Helmet + CORS + Rate Limiter**

---

## Struktur Modul Aktual (`src/`)

```text
backend/src/
├── app.js                          # Perakitan middleware, CORS, Helmet, Better Auth, dan router modul
├── server.js                       # Entrypoint server HTTP lokal / non-serverless
├── config/env.js                   # Validasi dan default environment variables
├── modules/                        # 12 router REST API (/api/...)
│   ├── ai.routes.js                # Status, pengaturan model AI, dan chat LangGraph staf/owner
│   ├── depot-profile.routes.js     # Profil depot publik/privat + upload & reset foto QRIS statis
│   ├── faq.routes.js               # Manajemen FAQ publik oleh Owner
│   ├── orders.routes.js            # Antrean pesanan, konfirmasi, bukti bayar + Vision AI, pelanggan, langganan
│   ├── products.routes.js          # Katalog produk & harga oleh Owner
│   ├── public.routes.js            # Katalog publik, QRIS statis (/public/qris.png), ETA ML, pesan & lacak order, chat publik
│   ├── reports.routes.js           # Rekap laporan, ekspor Excel (.xlsx), dan AI Insights
│   ├── telegram.routes.js          # Webhook bot Telegram, status, riwayat media, kirim pesan, setup webhook
│   ├── transactions.routes.js      # Pencatatan kasir POS, pembatalan, unggah & verifikasi bukti
│   ├── users.routes.js             # Manajemen akun staf & owner
│   ├── water-quality.routes.js     # Log pemeriksaan air (tabular + foto + ML/Vision) & servis filter
│   └── whatsapp.routes.js          # Webhook Fonnte, draf pesanan WA, handover, kirim pesan manual
└── lib/
    ├── ai/
    │   ├── chat.js                 # Entrypoint respons chat
    │   ├── langgraph-agent.js      # StateGraph (START -> prepare_context -> agent <-> tools -> END)
    │   ├── tools.js                # 5 tools LangGraph (katalog, kualitas air, ETA ML, cek order, buat draf order)
    │   ├── classifier.js           # Klien HTTP pra-klasifikasi intent (FastAPI AI_SERVICE_URL)
    │   ├── knowledge.js            # Retrieval deterministik dari DB resmi depot (profil, produk, FAQ, air)
    │   ├── openrouter.js           # Klien ChatOpenAI mengarah ke OpenRouter + error mapping
    │   ├── settings.js             # Resolusi model/prompt efektif (DB AiSetting -> Env -> Default)
    │   └── vision.js               # Vision AI helper: inspeksi foto air & pembaca nominal struk transfer
    ├── payments/
    │   ├── order-payments.js       # Orkestrasi tautan pembayaran & pelunasan otomatis
    │   └── sumopod.js              # Klien opsional SumoPod QRIS + verifikasi Svix/token webhook
    ├── telegram/
    │   ├── bot.js                  # Penanganan update Telegram, kirim barcode QRIS, & unggah bukti foto
    │   └── client.js               # Wrapper Bot API Telegram (sendMessage, sendPhoto, getFile, setWebhook)
    ├── whatsapp/
    │   ├── bot.js, fonnte.js, intent.js, order-parser.js, reply.js
    ├── delivery-eta-service.js     # Integrasi prediksi Delivery ETA ke layanan ML FastAPI + fallback
    ├── water-quality-service.js    # Integrasi prediksi potabilitas/foto air ke ML FastAPI + aturan Permenkes
    ├── analytics-service.js        # Perhitungan Intent Intelligence, Demand Forecasting, & Repurchase Radar
    ├── orders-service.js           # Logika pembuatan/konversi pesanan, langganan, dan capability token
    ├── transactions-service.js     # Perhitungan harga sisi server & agregasi transaksi
    ├── qris.js                     # Pengelolaan QRIS statis (DB Data URL -> fallback disk `frontend/public/qris.png`)
    ├── order-notify.js             # Notifikasi status pesanan keluar (WhatsApp / Telegram)
    ├── auth-config.js, auth-handler.js, auth.js, datetime.js, errors.js, http.js, prisma.js, rate-limit.js, storage-path.js, upload.js, validate.js
```

---

## Arsitektur AI & Integrasi ML

1. **Chatbot Agen LangGraph (`src/lib/ai/langgraph-agent.js`)**
   - Setiap pesan dari Website publik, Dashboard Staf, WhatsApp (`WA_REPLY_MODE=ai`), atau Telegram (`TELEGRAM_REPLY_MODE=ai`) diproses lewat graf stateful `StateGraph`:
     `START -> prepare_context -> agent <-> tools -> END`
   - Pada `prepare_context`, sistem memanggil layanan klasifikasi intent (`AI_SERVICE_URL/classify`) secara opsional serta memuat basis pengetahuan resmi langsung dari PostgreSQL (profil depot, produk aktif, FAQ terbit, status kualitas air terbaru, info QRIS).
   - Node `agent` memanggil OpenRouter dan dibekali **5 tools**: `get_depot_catalog`, `get_water_quality_status`, `estimate_delivery_eta`, `check_order_status`, dan `create_order_draft`. Jika model yang dipilih menolak parameter `tools`, graf otomatis *fallback* ke panggilan tanpa *tools*.
2. **Prediksi ML Operasional (`delivery-eta-service.js`, `water-quality-service.js`)**
   - Memanggil layanan FastAPI (`ML_SERVICE_URL` atau fallback ke `AI_SERVICE_URL` di Render): `POST /predict-delivery-eta` dan `POST /predict-water-quality`. Jika layanan ML belum diatur/timeout, backend memakai kalkulasi fallback deterministik agar aplikasi tetap berjalan mulus.
3. **Vision AI Asisten (`src/lib/ai/vision.js`)**
   - `analyzePaymentProof`: membaca gambar struk bukti transfer untuk memberi saran cepat (`COCOK`, `NOMINAL_BEDA`, `BUKAN_STRUK`, atau `TIDAK_TERBACA`) sebagai alat bantu staff sebelum klik verifikasi.
   - `describeWaterPhoto`: mendeteksi apakah foto yang diunggah benar-benar sampel air/filter dan memberi deskripsi visual tambahan.

---

## Fitur Utama yang Sudah Terimplementasi

- **Autentikasi & RBAC:** Login email/username (`POST /api/auth/sign-in/email`), perlindungan sesi cookie Better Auth, pemisahan akses `OWNER` vs `STAFF`.
- **Pemesanan Omnichannel & Langganan:** Pemesanan online publik (`/pesan`), bot WhatsApp (Fonnte), bot Telegram (`telegram/webhook`), draf pesanan manual, pelacakan publik berbasis *capability token*, pesanan ulang (*repeat order*), dan jadwal langganan berulang (`/api/subscriptions`).
- **Pembayaran QRIS Statis & Opsional SumoPod:** Owner dapat mengganti atau mereset foto QRIS dan nama pemilik (`A/N`) di dashboard (`/api/depot-profile/qris`); file disimpan aman di database (`qrisImageDataUrl`) dan disajikan di `GET /api/public/qris.png`. Webhook & pembuatan link SumoPod QRIS tersedia bila `SUMOPOD_API_KEY` diisi.
- **Kasir POS & Ekspor Laporan Excel:** Pencatatan transaksi dengan hitung harga di server, pembatalan beralasan, rekap harian/rentang, **AI Insights** (`/api/reports/ai-insights`), dan ekspor file `.xlsx` 3-sheet (`Ringkasan`, `Rekap Harian`, `Transaksi`) lewat `GET /api/reports/export`.

---

## Pengaturan Lokal & Pengujian

Salin `.env.example` menjadi `.env`, isi `DATABASE_URL` dan variabel opsional lainnya, lalu jalankan:

```bash
cd backend
npm install
npx prisma generate
npx prisma db push
npm run db:seed
npm run dev
```

Menjalankan seluruh suite pengujian otomatis (7 file tes: `agent`, `ai`, `api`, `features`, `payment`, `vision`, `whatsapp`):

```bash
npm test
```

> Catatan: Pengujian di `backend/tests/` bersifat integrasi & kontrak API (sebagian memakai database di `.env` dan server mock HTTP lokal untuk OpenRouter/Telegram/Fonnte/SumoPod/ML). Detail hasil eksekusi tersedia di [../docs/TEST-REPORT.md](../docs/TEST-REPORT.md).
