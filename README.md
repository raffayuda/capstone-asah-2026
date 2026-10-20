# Sistem Digitalisasi Depot Air Minum Tirta Mandiri

Aplikasi web untuk pencatatan transaksi, penyimpanan bukti pembayaran non-tunai, laporan pemasukan, dan informasi publik depot.

Spesifikasi lengkap ada di `frontend/PRD_APP.md` dan `frontend/PRD_CAPSTONE.md`.

## Struktur

```text
capstone-dicoding/
├── frontend/   React + Vite + Tailwind CSS + komponen bergaya shadcn/ui
├── backend/    Express.js + Better Auth + Prisma + PostgreSQL
├── services/
│   └── message-classifier/   Python + FastAPI (klasifikasi maksud pesan)
└── docs/
    └── API.md
```

`services/message-classifier/` adalah layanan model terpisah (tahap pra-generatif).
Ia mengklasifikasikan maksud pesan pelanggan sebelum diteruskan ke API generatif
(Gemini). Model dilatih sendiri dengan TF-IDF + Logistic Regression. Dokumentasi
lengkap ada di `services/message-classifier/README.md`.

## Menjalankan

Dua terminal:

```bash
cd backend
npm install
cp .env.example .env
# isi DATABASE_URL dan BETTER_AUTH_SECRET, lalu:
npm run db:setup
npm run dev
```

```bash
cd frontend
npm install
npm run dev
```

Frontend berjalan di `http://localhost:5173` dan memproxy `/api` ke `http://localhost:4000`. Login memakai email akun internal, contoh: `owner@depot.local` / `owner12345` (pemilik) dan `kasir@depot.local` / `kasir12345` (kasir).

Data disimpan di PostgreSQL melalui Prisma ORM. `npm run db:setup` membuat skema dan mengisi akun awal, produk, FAQ, dan transaksi contoh selama 30 hari terakhir. Alamat, nomor telepon, dan jam operasional sengaja dikosongkan agar halaman publik menampilkan empty state, bukan data karangan.

Layanan klasifikasi pesan (opsional, Python) dijalankan terpisah:

```bash
cd services/message-classifier
python -m venv .venv
.venv\Scripts\activate        # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python -m src.train           # latih model (sekali)
uvicorn app.main:app --port 8000
```

Chatbot asisten memakai **OpenRouter**. Isi `OPENROUTER_API_KEY` di `backend/.env`
lalu pilih model dari `Dashboard → Pengaturan Model AI` (tempel ID model dari
openrouter.ai). Jika `AI_SERVICE_URL` diisi `http://localhost:8000`, pesan
diklasifikasikan dahulu sebelum dikirim ke model generatif.

## Status Fitur

| Area | Status |
|---|---|
| Halaman publik (beranda, layanan, tentang, FAQ) | Selesai, membaca data dari API |
| Pesanan online publik (ambil di depot / diantar) | Selesai, token status tanpa akun |
| Status pesanan publik, unggah bukti bayar, pesan ulang | Selesai |
| Lacak pesanan: daftar di perangkat + cari nomor pesanan dan WhatsApp | Selesai |
| Notifikasi WhatsApp otomatis saat pesanan dibuat dan status berubah | Selesai, aktif bila `FONNTE_TOKEN` terisi |
| Antrean pesanan dashboard (web, WhatsApp, langganan) | Selesai, satu alur status |
| Pengantaran: alamat, jadwal, ongkos kirim tetap | Selesai, ongkir dari server |
| Bukti bayar pesanan + verifikasi owner sebelum selesai | Selesai |
| Pelanggan otomatis dari nomor WhatsApp + riwayat | Selesai |
| Langganan rutin (7/14/30 hari) + buat pesanan saat jatuh tempo | Selesai, tanpa scheduler otomatis |
| Login dan pembatasan role | Selesai |
| Ringkasan operasional | Selesai |
| Transaksi: buat, daftar, filter, detail, pembatalan | Selesai |
| Bukti pembayaran privat + verifikasi owner | Selesai |
| Laporan harian/mingguan/rentang | Selesai |
| Manajemen produk, informasi depot, FAQ, pengguna | Selesai |
| Ekspor CSV | Tombol tampil nonaktif, belum dibuat |
| Layanan klasifikasi pesan (FastAPI, tahap pra-generatif) | Selesai, lihat `services/message-classifier/` |
| Chatbot asisten (OpenRouter) dashboard + publik | Selesai, aktif bila `OPENROUTER_API_KEY` diisi |
| Pengaturan model AI (owner, ganti model tanpa restart) | Selesai |
| Pesanan WhatsApp (Fonnte) → satu antrean dengan web | Selesai, panduan: `docs/WHATSAPP-SETUP.md` |
| Database PostgreSQL + Prisma | Selesai |
| Autentikasi Better Auth (sesi, cookie httpOnly, rate limit) | Selesai |

## Dokumentasi

- Instalasi dan konfigurasi: `backend/README.md`
- Alur pesanan dan aturan status: `docs/ORDER-FLOW.md`
- Kontrak API: `docs/API.md`
- Menyambungkan WhatsApp (Fonnte): `docs/WHATSAPP-SETUP.md`
- Deploy ke Vercel: `docs/DEPLOY-VERCEL.md`

## Asumsi yang Perlu Dikonfirmasi

1. Transaksi dicatat oleh beberapa petugas, dan setiap petugas hanya dapat melihat transaksinya sendiri. Owner melihat semuanya.
2. Login memakai email, bukan username. Field `username` tetap disimpan untuk keperluan internal.
3. Pembayaran non-tunai memerlukan verifikasi manual oleh owner, dan status verifikasi terpisah dari status transaksi.
4. Website menerima pesanan online sebagai permintaan, bukan penjualan langsung. Petugas tetap mengonfirmasi stok, harga, dan jadwal sebelum pesanan menjadi transaksi.
5. Harga pada data contoh hanya contoh dan akan diisi pemilik depot melalui UI.
6. Penyimpanan bukti pembayaran sementara memakai folder privat di server; object storage jangka panjang belum ditentukan.
7. Ongkos kirim memakai tarif tetap per pesanan (`ORDER_DELIVERY_FEE`, bawaan Rp5.000), belum berbasis jarak.
8. Pelanggan tidak membuat akun. Halaman status memakai tautan bertoken, dan identitas pelanggan diambil dari nomor WhatsApp.