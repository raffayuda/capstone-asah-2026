# Backend — Depot Air Minum Tirta Mandiri

API Express.js untuk aplikasi depot, memakai **PostgreSQL + Prisma ORM** untuk penyimpanan dan **Better Auth** untuk autentikasi serta sesi.

## Menjalankan

```bash
npm install
cp .env.example .env
# isi DATABASE_URL, BETTER_AUTH_SECRET, lalu jalankan:
npm run db:setup
npm run dev
```

`npm run db:setup` menjalankan `prisma generate`, `prisma db push`, dan seed (membuat akun awal, profil depot, dan data contoh bila `SEED_DEMO_DATA=true`).

Server berjalan di `http://localhost:4000`. Cek kesehatan: `GET /api/health`.

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Menjalankan server dengan watch |
| `npm run db:setup` | Generate client, push skema, seed |
| `npm run db:push` | Menyinkronkan skema Prisma ke database |
| `npm run db:generate` | Generate Prisma Client |
| `npm run db:seed` | Menjalankan seed |
| `npm run db:studio` | Prisma Studio untuk melihat data |
| `npm test` | Menjalankan pengujian |

## Akun Awal

Dibuat oleh seed dari environment variable:

| Peran | Email | Password |
|---|---|---|
| Pemilik depot | `owner@depot.local` (`SEED_OWNER_EMAIL`) | `owner12345` (`SEED_OWNER_PASSWORD`) |
| Petugas kasir | `kasir@depot.local` (`SEED_STAFF_EMAIL`) | `kasir12345` (`SEED_STAFF_PASSWORD`) |

Seed bersifat idempoten: dijalankan ulang tidak menggandakan akun.

## Environment Variables

| Variabel | Keterangan |
|---|---|
| `DATABASE_URL` | Koneksi PostgreSQL, tanpa kredensial di repository |
| `BETTER_AUTH_SECRET` | Kunci Better Auth, minimal 32 karakter |
| `BETTER_AUTH_URL` | URL API, default `http://localhost:4000` |
| `CLIENT_ORIGIN` | Origin frontend yang diizinkan (pisahkan dengan koma) |
| `SEED_OWNER_*`, `SEED_STAFF_*` | Data akun awal untuk seed |
| `SEED_DEMO_DATA` | `true` membuat produk, FAQ, dan transaksi contoh |
| `PROOF_STORAGE_DIR` | Folder privat penyimpanan bukti pembayaran |
| `MAX_PROOF_SIZE_BYTES` | Batas ukuran bukti, default 5 MB |
| `AI_SERVICE_URL` | URL layanan klasifikasi pesan (FastAPI). Kosong = dilewati |
| `CLASSIFIER_TIMEOUT_MS` | Batas waktu panggilan klasifikasi, default 4000 ms |
| `OPENROUTER_API_KEY` | Kunci OpenRouter. Kosong = fitur AI nonaktif (503) |
| `OPENROUTER_MODEL` | Default model; owner dapat menimpanya dari dashboard |
| `OPENROUTER_TEMPERATURE`, `OPENROUTER_MAX_TOKENS` | Parameter generasi default |
| `OPENROUTER_TIMEOUT_MS` | Batas waktu panggilan model, default 20000 ms |
| `OPENROUTER_BASE_URL`, `OPENROUTER_APP_NAME`, `OPENROUTER_APP_URL` | Konfigurasi penyedia OpenRouter |
| `PUBLIC_CHAT_RATE_LIMIT`, `PUBLIC_CHAT_RATE_WINDOW_MS` | Pembatasan rate chatbot publik |
| `FONNTE_TOKEN` | Token device Fonnte. Kosong = WhatsApp nonaktif |
| `FONNTE_API_URL`, `FONNTE_TIMEOUT_MS` | Endpoint Fonnte, default `https://api.fonnte.com` |
| `WA_BOT_ENABLED` | `true` untuk mengaktifkan balas otomatis WhatsApp |
| `WA_REPLY_MODE` | `rules` (default, tanpa LLM) atau `ai` (OpenRouter) |
| `WA_MAX_REPLIES_PER_MINUTE` | Batas balasan otomatis per nomor per menit |
| `WA_USE_INBOXID` | `true` hanya bila menu Inbox di Fonnte aktif |
| `WA_WEBHOOK_SECRET` | Rahasia pada URL webhook. Kosong = webhook dimatikan (404) |
| `WA_DEVICE` | Opsional: hanya proses pesan dari device Fonnte ini |
| `WA_AUTO_ORDER` | `true` untuk membuat draf pesanan dari pesan berlabel pemesanan |
| `WA_HISTORY_LIMIT`, `WA_MEDIA_DIR`, `WA_MEDIA_MAX_BYTES` | Konteks percakapan dan penyimpanan lampiran |

Buat secret dengan: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`

`.env` tidak di-commit. Jangan gunakan nilai contoh di lingkungan produksi.

## Autentikasi

Better Auth menangani hashing kata sandi, sesi, dan cookie `httpOnly`. Selalu jawab request dengan nama header `Set-Cookie` milik Better Auth.

Endpoint yang dipakai frontend:

| Endpoint | Keterangan |
|---|---|
| `POST /api/auth/sign-in/email` | Body `{ email, password }`, mengembalikan `{ token, user }` |
| `POST /api/auth/sign-out` | Menghapus sesi |
| `GET /api/auth/get-session` | Mengembalikan `{ session, user }` atau `null` |

Field tambahan pada `User`: `username`, `role` (`OWNER`/`STAFF`), dan `isActive`. Akun dengan `isActive: false` ditolak saat membuat sesi, dan `requireAuth` juga memeriksa ulang status tersebut pada setiap request.

## Struktur

```text
prisma/
├── schema.prisma          Skema: User, Session, Account, Verification, Product,
│                          Transaction, TransactionItem, PaymentProof,
│                          DepotProfile, Faq, AiSetting, AuditLog
├── seed.js                Akun awal + data contoh
prisma.config.ts          Konfigurasi Prisma 7 (datasource url, lokasi seed)
src/
├── app.js                 Express app (diekspor untuk pengujian)
├── server.js              Entry point listen
├── config/env.js          Validasi environment variable dengan zod
├── lib/
│   ├── auth-config.js     Konfigurasi Better Auth + adapter Prisma
│   ├── auth-handler.js    Penangan route /api/auth/*
│   ├── auth.js            requireAuth, requireRole berbasis sesi Better Auth
│   ├── prisma.js          Klien Prisma dengan driver adapter pg
│   ├── datetime.js        Batas hari zona Asia/Jakarta
│   ├── errors.js          ApiError + error handler konsisten
│   ├── rate-limit.js      Rate limiter in-memory untuk endpoint publik
│   ├── transactions-service.js  Aturan transaksi bersama (harga dari katalog)
│   ├── upload.js          Multer penyimpanan bukti secara privat
│   ├── validate.js        Middleware validasi zod
│   ├── ai/
│   │   ├── chat.js        Orkestrasi chatbot (klasifikasi → konteks → model)
│   │   ├── classifier.js  Klien layanan klasifikasi FastAPI (degradasi aman)
│   │   ├── knowledge.js   Bangun konteks dari profil, layanan, FAQ
│   │   ├── openrouter.js  Klien OpenRouter (chat + daftar model)
│   │   └── settings.js    Resolusi pengaturan model (DB → env → default)
│   └── whatsapp/
│       ├── bot.js         Alur pesan masuk: catat → maksud → pesanan → balas
│       ├── fonnte.js      Klien Fonnte (kirim pesan)
│       ├── intent.js      Penentuan maksud berbasis aturan kata kunci
│       ├── order-parser.js  Ekstraksi draf pesanan dari teks chat (heuristik)
│       └── reply.js       Balasan WhatsApp dari data depot (tanpa LLM)
└── modules/               products, transactions, reports, depot-profile, faq,
                           users, public, ai, whatsapp
```

## Aturan Bisnis yang Ditegakkan

- Total transaksi selalu dihitung ulang di server dari harga produk; nilai total dari klien diabaikan.
- Transaksi dan seluruh item disimpan dalam satu `prisma.$transaction`.
- Harga dan nama produk disimpan sebagai snapshot per item, sehingga perubahan harga tidak mengubah histori.
- Produk nonaktif tidak dapat ditambahkan ke transaksi baru (422).
- Transaksi tidak dapat dihapus permanen, hanya dibatalkan dengan alasan, pelaku, dan waktu; pembatalan tercatat di `AuditLog`.
- Bukti pembayaran hanya untuk transaksi non-tunai berstatus selesai, disimpan di folder privat tanpa `express.static`, dan hanya dapat diambil setelah autentikasi serta pemeriksaan akses role.
- Status verifikasi pembayaran terpisah dari status transaksi; hanya owner yang dapat mengubahnya.
- Laporan hanya menghitung transaksi berstatus selesai, dengan agregasi di database dan batas hari `Asia/Jakarta`.
- Uang disimpan sebagai bilangan bulat rupiah.

## Asisten AI (OpenRouter)

Chatbot tersedia di dashboard (`/dashboard/chatbot`) dan publik (`/chatbot`).

Alur: pesan pelanggan → (opsional) klasifikasi maksud lewat layanan FastAPI
(`AI_SERVICE_URL`) → konteks resmi diambil dari database sesuai label → prompt
dikirim ke **OpenRouter**.

- Model generatif **fleksibel**: owner memilih model di
  `/dashboard/pengaturan-ai` dengan menempelkan ID model dari openrouter.ai,
  atau menetapkan default lewat `OPENROUTER_MODEL`. Pengaturan owner tersimpan
  di tabel `AiSetting` dan langsung berlaku tanpa restart.
- Kunci API hanya dari environment (`OPENROUTER_API_KEY`), tidak pernah
  disimpan di database maupun dikirim ke frontend.
- Konteks dibangun dari profil depot, layanan & harga aktif, jam operasional,
  dan FAQ yang dipublikasikan. Data transaksi dan bukti pembayaran tidak pernah
  dikirim ke model.
- Jika layanan klasifikasi mati atau `AI_SERVICE_URL` kosong, chatbot tetap
  berjalan memakai seluruh konteks depot.
- Jika `OPENROUTER_API_KEY` kosong, endpoint chat mengembalikan
  `503 AI_NOT_CONFIGURED` dan UI menampilkan status belum aktif.

Retrieval saat ini berbasis label + pencocokan kata kunci (deterministik), bukan
embedding/vector store. Lihat PRD untuk rencana peningkatan ke RAG penuh.

## Bot WhatsApp (Fonnte)

Pesanan pelanggan dari WhatsApp masuk otomatis ke dashboard sebagai **draf pesanan**.

Alur: pesan masuk → webhook Fonnte → dicatat → maksud pesan ditentukan
(klasifikasi ML bila aktif, dilengkapi aturan kata kunci) → dibalas dari data
depot → bila maksudnya `pemesanan`, dibuat draf `Order` (status `BARU`).

Cara menyusun balasan diatur `WA_REPLY_MODE`:

- `rules` (**default**) — balasan disusun dari database depot (harga, jam
  operasional, alamat, kontak). Cepat, gratis, deterministik, dan tidak mungkin
  mengarang fakta. Tidak memanggil LLM.
- `ai` — memakai OpenRouter dengan konteks depot. Lebih luwes, tetapi lebih
  lambat dan berbiaya. Kegagalan/timeout model tidak menghentikan bot.

Bot tetap berfungsi tanpa layanan klasifikasi FastAPI: maksud pesanan
(harga/jam/pemesanan/keluhan/informasi) dikenali dari aturan kata kunci.

Pengaman anti-loop (penting, karena WhatsApp Web kadang melaporkan pesan yang
dikirim device sendiri sebagai pesan masuk):

1. Pesan dari nomor device sendiri (`WA_DEVICE`) tidak pernah dibalas.
2. Pesan masuk yang identik dengan balasan kita <5 menit terakhir dianggap
   pantulan dan diabaikan (perbandingan memakai teks yang dinormalkan).
3. Batas `WA_MAX_REPLIES_PER_MINUTE` (default 8) balasan per nomor per menit.

Penting:

- Chat **tidak pernah** membuat transaksi keuangan langsung. Staff/owner membuka
  **Pesanan WhatsApp**, melengkapi item dari katalog, lalu menekan
  **Jadikan transaksi**. Harga dan total dihitung ulang server dari katalog.
- Foto bukti transfer dari pelanggan disimpan privat (folder
  `WA_MEDIA_DIR`) dan hanya dapat dibuka pengguna terautentikasi.
- Instruksi menyambungkan nomor: lihat `docs/WHATSAPP-SETUP.md`.
- Fonnte adalah layanan **tidak resmi** (WhatsApp Web) dan berisiko banned;
  gunakan nomor sekunder. Fonnte belum menyediakan signature webhook, sehingga
  URL webhook diamankan dengan `WA_WEBHOOK_SECRET`.
- Lampiran (gambar) hanya bisa diterima pada paket Fonnte yang mendukung
  attachment (per dokumentasi Fonnte: Super/Advanced/Ultra). Paket free = teks saja.

## Pengujian

```bash
npm test
```

Pengujian berjalan terhadap database yang dikonfigurasi di `.env`. Setiap suite membuat pengguna uji dengan email unik, membersihkan produk dan transaksinya sebelum tiap test, serta menghapus data uji saat selesai.

Skenario yang diuji: sesi login, penolakan endpoint privat tanpa sesi, pembatasan role laporan, penolakan akun nonaktif, perhitungan total di server, penolakan produk nonaktif, kestabilan harga historis, pembatasan akses transaksi antar petugas, validasi unggah bukti, pembatasan pembacaan bukti, pencatatan pembatalan, kesesuaian rekap laporan dengan penjumlahan manual, pembatasan akses pengaturan AI (owner), perubahan model, serta respons `503` saat kunci OpenRouter belum diisi.

## Data Contoh

Data contoh dibuat oleh seed ketika `SEED_DEMO_DATA=true`: 5 produk (satu nonaktif) dengan harga contoh, 4 FAQ, dan transaksi 30 hari terakhir. Profil depot sengaja dikosongkan pada alamat, telepon, dan jam operasional agar UI menampilkan empty state, bukan data karangan. Hapus data contoh sebelum demo dengan data nyata.

## Yang Ditunda

- Verifikasi pembayaran otomatis dari gambar.
- Ekspor CSV laporan.
- Retrieval RAG penuh dengan embedding + vector store (saat ini retrieval masih
  berbasis label + kata kunci).
- Streaming jawaban chatbot (saat ini respons tunggal).
- Penguraian pesanan WhatsApp memakai model (saat ini heuristik deterministik;
  staff tetap wajib memeriksa draf).
- Notifikasi WhatsApp keluar (mis. pesanan siap) dan pemesanan online di website.
- Penyimpanan bukti pada object storage; saat ini masih folder privat di server.