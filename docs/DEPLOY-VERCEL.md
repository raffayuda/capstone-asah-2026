# Deploy ke Vercel (services mode: frontend + backend)

Satu project Vercel, banyak service, satu domain:

```text
<root>/
├── vercel.json         <- definisi services + routing publik
├── backend/            <- service "backend" (Express)
│   ├── index.js        <- entry yang dipakai Vercel (default export = app Express)
│   └── src/            <- kode aplikasi (dipakai apa adanya, juga untuk lokal)
├── frontend/           <- service "frontend" (Vite, disajikan statis)
└── services/
    └── message-classifier/   <- OPSIONAL, belum dijadikan service
```

Routing publik (top-level rewrites, dari paling spesifik):

| Path | Diarahkan ke |
|---|---|
| `/api/(.*)` | service `backend` |
| `/(.*)` | service `frontend` |

**Penting — SPA fallback ada di dalam service `frontend`.** Dokumentasi Vercel:
*"Routing into a service is final. If no route matches inside the service, Vercel
does not fall back to your other top-level rewrites."* Jadi begitu permintaan
masuk ke service `frontend`, service itulah yang mengatur sisanya. Karena
frontend adalah static host, `/login` atau `/dashboard` (rute sisi klien) akan
404 kecuali ada fallback ke `index.html`:

```json
"frontend": {
  "root": "frontend",
  "framework": "vite",
  "routes": [
    { "handle": "filesystem" },
    { "src": "/(.*)", "dest": "/index.html" }
  ]
}
```

`handle: filesystem` membuat aset nyata (`/assets/*.js`, `/assets/*.css`) tetap
disajikan apa adanya; sisanya diarahkan ke `index.html` agar React Router bekerja.

Karena satu domain, cookie sesi Better Auth tetap **same-origin** sehingga login
aman, dan frontend tidak perlu tahu URL backend (`VITE_API_URL` dibiarkan kosong
sehingga memakai `/api`).

---

## Mengapa tidak ada binding

Binding dipakai bila **satu service memanggil service lain dari sisi server**.
Pada proyek ini hal itu tidak terjadi:

- **frontend** hanya aset statis. Ia memanggil `/api/*` dari **browser**
  pengguna, bukan dari kode server, jadi tidak butuh binding.
- **backend** tidak pernah memanggil frontend.

Satu-satunya kandidat binding adalah **backend → layanan klasifikasi Python**
(`services/message-classifier`). Service itu belum dijadikan service Vercel, dan
di Vercel `AI_SERVICE_URL` sengaja dikosongkan karena bot WhatsApp kini memakai
aturan kata kunci (`WA_REPLY_MODE=rules`). Lihat bagian "Menambahkan classifier".

---

## 1. Prasyarat

- PostgreSQL yang dapat diakses publik, **URL pooled** (serverless membuka banyak
  koneksi singkat).
- Kode sudah di-push ke Git.

## 2. Siapkan database (sekali, dari komputer Anda)

```bash
cd backend
npm install
npm run db:push
npm run db:seed     # opsional
```

## 3. Import di Vercel

1. Vercel → **New Project** → pilih repository.
2. **Root Directory**: akar repo (`./`).
3. Konfigurasi diambil dari `vercel.json` (jangan isi Build/Output Command).
4. Environment Variables (project-level, dipakai kedua service):

| Variabel | Nilai |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | URL pooled PostgreSQL |
| `BETTER_AUTH_SECRET` | string acak ≥32 karakter |
| `BETTER_AUTH_URL` | `https://<domain>.vercel.app` |
| `CLIENT_ORIGIN` | `https://<domain>.vercel.app` |
| `OPENROUTER_API_KEY` | kunci OpenRouter (chatbot dashboard & publik) |
| `OPENROUTER_MODEL` | mis. `openrouter/auto` |
| `FONNTE_TOKEN` | token device Fonnte |
| `WA_BOT_ENABLED` | `true` |
| `WA_REPLY_MODE` | `rules` (tanpa LLM, cepat) |
| `WA_WEBHOOK_SECRET` | rahasia webhook |
| `WA_DEVICE` | nomor device, mis. `081586139832` |
| `AI_SERVICE_URL` | **kosongkan** |
| `MAX_PROOF_SIZE_BYTES` | `4194304` (4 MB) |
| `SEED_DEMO_DATA` | `false` |

5. **Deploy**.

## 4. Setelah deploy

1. Samakan `BETTER_AUTH_URL` dan `CLIENT_ORIGIN` dengan domain final, lalu redeploy.
2. `https://<domain>/api/health` harus mengembalikan JSON.
3. Perbarui Webhook Fonnte:
   `https://<domain>/api/whatsapp/webhook?token=<WA_WEBHOOK_SECRET>` (Auto read = ON).
4. Uji login dashboard dan satu pesan WhatsApp.

---

## Batasan

| Batasan | Dampak | Solusi |
|---|---|---|
| Filesystem serverless hanya `/tmp` (sementara) | **Bukti pembayaran & lampiran WhatsApp tidak bertahan** antar-request/deploy. Unggah & pratinjau tetap jalan pada instance yang sama | Object storage: Vercel Blob / S3 / Supabase Storage |
| Batas body request 4,5 MB | Sudah ditangani: unggahan otomatis dibatasi 4 MB di serverless | — |
| Python/scikit-learn tidak cocok untuk serverless (cold start besar, model tidak ikut ter-commit) | Layanan klasifikasi tidak aktif; maksud pesan dikenali dengan aturan kata kunci | Lihat bagian berikut |
| Cold start | Permintaan pertama setelah idle lambat | Normal |
| Rate limiter in-memory | Per-instance, bukan global | Redis untuk produksi |

## Menambahkan classifier sebagai service ketiga (opsional)

Bisa dilakukan bila ingin model ML aktif di produksi:

```json
"services": {
  "backend": {
    "root": "backend",
    "framework": "express",
    "bindings": [
      { "type": "service", "service": "classifier", "format": "url", "env": "AI_SERVICE_URL" }
    ]
  },
  "frontend": { "root": "frontend", "framework": "vite" },
  "classifier": {
    "root": "services/message-classifier",
    "entrypoint": "app.main:app",
    "buildCommand": "pip install -r requirements.txt && python -m src.train"
  }
}
```

Catatan: `models/*.joblib` di-ignore git, jadi model harus dilatih saat build
(perintah di atas) atau artefaknya di-commit. Tanpa binding, backend memakai
aturan kata kunci — bot tetap berfungsi.

## Troubleshooting

| Gejala | Kemungkinan penyebab |
|---|---|
| Build sukses tapi `/api/*` 500 | `prisma generate` gagal (postinstall di `backend/package.json`) — cek build log |
| `/api/*` 404 | Routing ke service `backend` salah, atau `backend/index.js` tidak terdeteksi |
| Refresh di `/dashboard` atau `/login` 404 | SPA fallback belum aktif. Pastikan `routes` ada **di dalam service `frontend`** (bukan di top-level) |
| Login gagal hanya di Vercel | `BETTER_AUTH_URL`/`CLIENT_ORIGIN` belum sama dengan domain Vercel |
| Webhook Fonnte 404 | `WA_WEBHOOK_SECRET` belum diisi, atau URL salah |
