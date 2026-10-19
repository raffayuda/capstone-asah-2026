# Deploy ke Vercel (satu project: frontend + backend)

Struktur deploy: frontend Vite disajikan sebagai aset statis, backend Express
berjalan sebagai **satu serverless function** (`api/index.js`), dan semua
permintaan `/api/*` diarahkan ke sana oleh `vercel.json`. Karena satu domain,
cookie sesi Better Auth tetap *same-origin* sehingga login aman.

```text
<root>/
├── api/index.js        <- entry serverless (membungkus backend/src/app.js)
├── vercel.json         <- rewrites + konfigurasi function
├── package.json        <- dependency untuk function + prisma generate
├── backend/            <- kode Express (dipakai apa adanya)
└── frontend/           <- React + Vite (di-build ke frontend/dist)
```

---

## 1. Prasyarat

- Database PostgreSQL yang bisa diakses publik. **Gunakan URL pooled**
  (mis. Prisma Postgres `pooled.db.prisma.io`) karena serverless membuka banyak
  koneksi singkat.
- Kode sudah di-push ke GitHub/GitLab.

## 2. Siapkan database

Jalankan sekali dari komputer Anda (bukan dari Vercel, karena build tidak boleh
mengubah skema):

```bash
cd backend
npm install
npm run db:push     # menyesuaikan skema
npm run db:seed     # opsional: akun awal + data contoh
```

## 3. Import project di Vercel

1. Vercel → **New Project** → pilih repository.
2. **Root Directory**: biarkan di akar repo (`./`).
3. **Framework Preset**: `Other`. Build & output sudah diatur `vercel.json`.
4. Tambahkan **Environment Variables** (Production):

| Variabel | Nilai |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | URL pooled PostgreSQL |
| `BETTER_AUTH_SECRET` | string acak ≥32 karakter |
| `BETTER_AUTH_URL` | `https://<nama-app>.vercel.app` |
| `CLIENT_ORIGIN` | `https://<nama-app>.vercel.app` |
| `OPENROUTER_API_KEY` | kunci OpenRouter (untuk chatbot dashboard/publik) |
| `OPENROUTER_MODEL` | mis. `openrouter/auto` |
| `FONNTE_TOKEN` | token device Fonnte |
| `WA_BOT_ENABLED` | `true` |
| `WA_REPLY_MODE` | `rules` |
| `WA_WEBHOOK_SECRET` | rahasia webhook Anda |
| `WA_DEVICE` | nomor device, mis. `081586139832` |
| `AI_SERVICE_URL` | **kosongkan** (lihat Batasan) |
| `MAX_PROOF_SIZE_BYTES` | `4194304` (4 MB, di bawah batas platform 4,5 MB) |
| `SEED_DEMO_DATA` | `false` |

5. **Deploy**.

## 4. Setelah deploy

1. Catat domain final (mis. `https://depot-tirta.vercel.app`).
2. Pastikan `BETTER_AUTH_URL` dan `CLIENT_ORIGIN` sama dengan domain itu, lalu
   **redeploy** bila baru diubah.
3. Uji: `https://<domain>/api/health` harus mengembalikan JSON.
4. Perbarui **Webhook** di Fonnte menjadi:
   ```text
   https://<domain>/api/whatsapp/webhook?token=<WA_WEBHOOK_SECRET>
   ```
   dan pastikan **Auto read = ON**.
5. Login dashboard dengan akun hasil seed.

---

## Batasan yang harus diketahui

| Batasan | Dampak | Solusi |
|---|---|---|
| Filesystem serverless read-only (hanya `/tmp`, sementara) | **Bukti pembayaran & lampiran WhatsApp TIDAK bertahan** antar-request/deploy. Unggah & pratinjau tetap bekerja selama instance yang sama masih hidup | Pindahkan ke object storage: Vercel Blob, S3, atau Supabase Storage |
| Batas body request Vercel 4,5 MB | Sudah ditangani: batas unggah otomatis diturunkan ke 4 MB di serverless | — |
| Layanan klasifikasi FastAPI tidak bisa jalan di Vercel | `AI_SERVICE_URL` dikosongkan; bot WhatsApp tetap berfungsi karena maksud pesan dikenali dengan aturan kata kunci | Jalankan classifier di layanan terpisah, lalu isi `AI_SERVICE_URL` |
| Cold start | Permintaan pertama setelah idle terasa lambat | Normal pada serverless |
| Rate limiter in-memory | Batas dihitung per-instance, bukan global | Untuk produksi: gunakan store bersama (Redis) |
| Durasi function maksimum | Diatur `maxDuration: 60` detik di `vercel.json` (sesuaikan dengan paket Vercel Anda) | — |

## Troubleshooting

| Gejala | Kemungkinan penyebab |
|---|---|
| Halaman 404 saat refresh di `/dashboard` | Rewrite SPA belum aktif — pastikan `vercel.json` terpakai (Root Directory di akar repo) |
| `500` pada semua `/api/*` | Dependency belum terpasang di root, atau `prisma generate` gagal (lihat build log) |
| Login berhasil di lokal, gagal di Vercel | `BETTER_AUTH_URL`/`CLIENT_ORIGIN` belum sama dengan domain Vercel |
| Webhook Fonnte 404 | `WA_WEBHOOK_SECRET` belum diisi di Vercel, atau URL salah |
| Bukti pembayaran hilang setelah beberapa saat/di-deploy ulang | Batasan filesystem serverless — perlu object storage |
