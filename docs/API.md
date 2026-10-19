# API — Depot Air Minum Tirta Mandiri

Base URL pengembangan: `http://localhost:4000/api`

Format respons:

- Sukses: `{ "data": ... }`, dengan daftar berhalaman memakai `{ "data": { "items": [], "meta": {} } }`.
- Gagal: `{ "error": { "code": "KODE", "message": "pesan", "details": [] } }`

Autentikasi ditangani Better Auth. Sesi disimpan di database dan cookie `better-auth.session_token` (`httpOnly`, `sameSite=lax`). Frontend mengirim kredensial pada setiap request (`credentials: include`). Endpoint privat mengembalikan `401` bila sesi tidak valid. Password disimpan dalam bentuk hash oleh Better Auth (scrypt) dan tidak pernah dikembalikan API.

Kode error yang digunakan:

| HTTP | Kode | Keterangan |
|---|---|---|
| 400 | `BAD_REQUEST` | Input tidak valid, disertai `details` per field |
| 401 | `UNAUTHORIZED` | Sesi tidak ada atau berakhir |
| 403 | `FORBIDDEN` | Role tidak sesuai atau data bukan miliknya |
| 404 | `NOT_FOUND` | Data atau endpoint tidak tersedia |
| 409 | `CONFLICT` | Tabrakan state, mis. transaksi sudah dibatalkan |
| 422 | `UNPROCESSABLE_ENTITY` | Aturan bisnis dilanggar |
| 429 | `TOO_MANY_REQUESTS` | Rate limit login terlampaui |
| 500 | `INTERNAL_ERROR` | Kesalahan server (tanpa stack trace di produksi) |

## Health

| Method | Endpoint | Akses |
|---|---|---|
| GET | `/health` | Publik |

## Autentikasi

| Method | Endpoint | Akses | Body |
|---|---|---|---|
| POST | `/auth/sign-in/email` | Publik, rate limited | `{ email, password }` |
| POST | `/auth/sign-out` | Publik | — |
| GET | `/auth/get-session` | Publik | — |

`sign-in/email` mengembalikan `{ token, user }` dengan `user` berisi `id`, `name`, `email`, `username`, `role`, dan `isActive`, lalu mengatur cookie sesi. `get-session` mengembalikan `{ session, user }` atau `null` bila belum login. Rate limit Better Auth: 10 percobaan sign-in per menit per IP.

Akun dengan `isActive: false` tidak dapat membuat sesi, dan `requireAuth` memeriksa ulang status tersebut pada setiap request. Field `role` dan `isActive` tidak dapat diisi sendiri lewat body sign-up.

Navigasi setelah login diarahkan ke `/dashboard/transaksi` untuk role `STAFF`.

## Endpoint Publik

Tidak membutuhkan autentikasi. Hanya data yang ditandai publik yang dikembalikan.

| Method | Endpoint | Keterangan |
|---|---|---|
| GET | `/public/products` | Produk aktif saja |
| GET | `/public/depot-profile` | `null` bila `isPublishedOnWebsite` false |
| GET | `/public/faqs` | Hanya FAQ dengan `isPublished` true |

## Produk / Layanan

| Method | Endpoint | Akses |
|---|---|---|
| GET | `/products` | Pengguna terautentikasi |
| POST | `/products` | `OWNER` |
| PATCH | `/products/:id` | `OWNER` |

Body `POST`: `{ name, description?, price, isActive? }`. Body `PATCH`: subset dari field yang sama.

Aturan: `price` bilangan bulat `>= 0`. Perubahan harga tidak mengubah harga historis pada transaksi.

## Transaksi

| Method | Endpoint | Akses |
|---|---|---|
| GET | `/transactions` | Pengguna terautentikasi (`STAFF` hanya miliknya) |
| POST | `/transactions` | Pengguna terautentikasi |
| GET | `/transactions/:id` | Pemilik transaksi atau `OWNER` |
| POST | `/transactions/:id/payment-proof` | Pemilik transaksi atau `OWNER` |
| GET | `/transactions/:id/proof` | Pemilik transaksi atau `OWNER` |
| POST | `/transactions/:id/cancel` | Pemilik transaksi atau `OWNER` |
| PATCH | `/transactions/:id/payment-verification` | `OWNER` |

### GET `/transactions`

Query parameter:

| Parameter | Tipe | Keterangan |
|---|---|---|
| `page` | integer ≥ 1 | Default 1 |
| `pageSize` | integer 1–100 | Default 10 |
| `search` | string | Pencarian sebagian nomor transaksi |
| `from`, `to` | `YYYY-MM-DD` | Rentang tanggal inklusif menurut Asia/Jakarta |
| `status` | `SELESAI` \| `DIBATALKAN` | Filter status |
| `paymentMethod` | `TUNAI` \| `NON_TUNAI` | Filter metode |
| `cashierId` | string | Hanya berlaku untuk `OWNER` |

`meta` berisi `{ page, pageSize, total, totalPages }`.

### POST `/transactions`

```json
{
  "items": [{ "productId": "prd-1", "quantity": 2 }],
  "paymentMethod": "TUNAI",
  "notes": "opsional"
}
```

Respons `201` berisi transaksi lengkap dengan `totalAmount` hasil perhitungan server. Total yang dikirim klien selalu diabaikan. Produk nonaktif menghasilkan `422`.

### POST `/transactions/:id/payment-proof`

`multipart/form-data` dengan field `proof`. JPEG, PNG, atau WebP, maksimal 5 MB. Hanya untuk transaksi non-tunai berstatus `SELESAI`. Mengunggah ulang akan mengganti berkas sebelumnya. Status verifikasi bukti selalu kembali menjadi `UNVERIFIED` setelah unggah baru.

### GET `/transactions/:id/proof`

Mengembalikan berkas gambar dengan `Content-Type` sesuai unggahan. `404` bila belum ada bukti. Tidak ada URL publik; setiap akses melewati pemeriksaan sesi dan role.

### POST `/transactions/:id/cancel`

Body `{ reason }` minimal 5 karakter. Transaksi tidak dihapus, dan `cancelReason`, `cancelledAt`, serta `cancelledBy` dicatat. Transaksi dibatalkan dikeluarkan dari laporan pemasukan.

### PATCH `/transactions/:id/payment-verification`

Body `{ verificationStatus: "UNVERIFIED" | "VERIFIED" | "REJECTED", note? }`. Status verifikasi terpisah dari status transaksi dan tidak memengaruhi status transaksi.

## Laporan

| Method | Endpoint | Akses |
|---|---|---|
| GET | `/reports/summary` | Pengguna terautentikasi (`STAFF` cakupannya miliknya) |
| GET | `/reports/daily` | Pengguna terautentikasi |
| GET | `/reports/weekly` | Pengguna terautentikasi |
| GET | `/reports/range` | `OWNER` |

Query: `from`, `to`, atau `date` (rentang 7 hari terakhir bila `from` tidak diisi). Maksimal 366 hari.

Field respons:

| Field | Keterangan |
|---|---|
| `completedTransactions` | Transaksi berstatus selesai |
| `cancelledTransactions` | Transaksi dibatalkan |
| `totalAmount` | Total nilai transaksi selesai |
| `cashTotal` | Total pembayaran tunai |
| `nonCashTotal` | Total pembayaran non-tunai |
| `unverifiedTotal` | Nilai non-tunai yang belum diverifikasi |
| `daily[]` | Rincian per tanggal (endpoint `/reports/range`) |

Semua agregasi dilakukan di backend dengan batas hari `Asia/Jakarta`.

## Informasi Depot

| Method | Endpoint | Akses |
|---|---|---|
| GET | `/depot-profile` | Pengguna terautentikasi |
| PATCH | `/depot-profile` | `OWNER` |

Field: `name`, `tagline`, `description`, `address`, `phone`, `whatsapp`, `email`, `instagram`, `openingHours` (objek hari ke jam), `isPublishedOnWebsite`.

## FAQ

| Method | Endpoint | Akses |
|---|---|---|
| GET | `/faq` | `OWNER` |
| POST | `/faq` | `OWNER` |
| PATCH | `/faq/:id` | `OWNER` |
| DELETE | `/faq/:id` | `OWNER` |

Body: `{ question, answer, isPublished?, sortOrder? }`.

## Pengguna

| Method | Endpoint | Akses |
|---|---|---|
| GET | `/users` | `OWNER` |
| POST | `/users` | `OWNER` |
| PATCH | `/users/:id` | `OWNER` |

Body `POST`: `{ name, email, username, password, role }`. Password minimal 8 karakter, disimpan sebagai hash oleh Better Auth. `PATCH` menerima `{ name?, role?, isActive?, password? }`.

## Asisten AI (OpenRouter)

Chatbot memakai penyedia **OpenRouter**, sehingga model dapat diganti tanpa mengubah kode. Alur: pesan → (opsional) klasifikasi maksud lewat layanan FastAPI (`AI_SERVICE_URL`) → konteks resmi diambil dari database → prompt dikirim ke OpenRouter.

| Method | Endpoint | Akses | Keterangan |
|---|---|---|---|
| GET | `/ai/status` | Pengguna terautentikasi | Status model aktif, sumbernya, dan status layanan klasifikasi |
| GET | `/ai/settings` | `OWNER` | Pengaturan efektif + nilai default dari environment |
| PATCH | `/ai/settings` | `OWNER` | Ubah `model`, `temperature`, `maxTokens`, `systemPrompt` |
| GET | `/ai/models` | `OWNER` | Daftar model OpenRouter (`?search=`, `?limit=`) untuk dipilih owner |
| POST | `/ai/chat` | Pengguna terautentikasi | Kirim pesan ke asisten |

### PATCH `/ai/settings`

```json
{ "model": "openai/gpt-4o-mini", "temperature": 0.3, "maxTokens": 600 }
```

- `model` diisi ID model OpenRouter (mis. `anthropic/claude-3.5-sonnet`). Nilai `null` mengembalikan ke default `OPENROUTER_MODEL`.
- Kunci API **tidak** dikelola lewat endpoint ini; hanya dari environment (`OPENROUTER_API_KEY`).
- Perubahan langsung berlaku untuk percakapan berikutnya tanpa restart.

### POST `/ai/chat`

```json
{ "message": "Berapa harga galon isi ulang?", "history": [{ "role": "user", "content": "halo" }] }
```

Respons:

```json
{
  "data": {
    "reply": "Harga galon isi ulang adalah ...",
    "status": "answered",
    "classification": { "available": true, "label": "harga_produk", "confidence": 0.99, "needsClarification": false },
    "model": "openai/gpt-4o-mini",
    "knowledgeSources": ["profil depot", "jam operasional", "layanan & harga", "FAQ depot"],
    "usage": { "promptTokens": 320, "completionTokens": 40, "totalTokens": 360 }
  }
}
```

`status` bernilai `answered` atau `clarification` (pesan kurang jelas, tidak memanggil model generatif).

Kode error khusus AI:

| HTTP | Kode | Keterangan |
|---|---|---|
| 402 | `AI_INSUFFICIENT_CREDIT` | Kredit OpenRouter tidak cukup |
| 429 | `AI_RATE_LIMITED` | Rate limit penyedia model |
| 502 | `AI_AUTH_ERROR` / `AI_UPSTREAM_ERROR` / `AI_UNREACHABLE` / `AI_MODEL_NOT_FOUND` | Masalah kunci, model, atau koneksi ke OpenRouter |
| 503 | `AI_NOT_CONFIGURED` | `OPENROUTER_API_KEY` belum diisi |
| 504 | `AI_TIMEOUT` | Model melewati `OPENROUTER_TIMEOUT_MS` |

## Chatbot Publik

Tidak memerlukan login, dibatasi rate per IP (`PUBLIC_CHAT_RATE_LIMIT` per `PUBLIC_CHAT_RATE_WINDOW_MS`, default 20/menit).

| Method | Endpoint | Keterangan |
|---|---|---|
| GET | `/public/ai/status` | `{ enabled, classifierConfigured }` |
| POST | `/public/ai/chat` | Body `{ message, history? }`; pesan maksimal 500 karakter |

Data transaksi dan bukti pembayaran tidak pernah dikirim ke model generatif.

## Pesanan WhatsApp (Fonnte)

Bot WhatsApp memakai webhook Fonnte. Pesan masuk dicatat, diklasifikasikan maksudnya, dibalas otomatis memakai konteks depot, dan — bila terdeteksi sebagai pemesanan — dibuat **draf pesanan** yang wajib dikonfirmasi staff. Chat tidak pernah langsung membuat transaksi keuangan.

| Method | Endpoint | Akses | Keterangan |
|---|---|---|---|
| POST | `/whatsapp/webhook?token=<RAHASIA>` | Publik (token rahasia) | Callback Fonnte |
| GET | `/whatsapp/status` | Pengguna terautentikasi | Status bot, konfigurasi, dan statistik |
| GET | `/whatsapp/orders` | Pengguna terautentikasi | Daftar pesanan (`?page`, `?pageSize`, `?status`, `?search`) |
| POST | `/whatsapp/orders` | Pengguna terautentikasi | Buat pesanan manual |
| GET | `/whatsapp/orders/:id` | Pengguna terautentikasi | Detail pesanan + percakapan |
| PATCH | `/whatsapp/orders/:id` | Pengguna terautentikasi | Ubah pelanggan, metode bayar, status, dan item |
| POST | `/whatsapp/orders/:id/convert` | Pengguna terautentikasi | Jadikan transaksi |
| POST | `/whatsapp/orders/:id/cancel` | Pengguna terautentikasi | Batalkan pesanan |
| GET | `/whatsapp/messages` | Pengguna terautentikasi | Riwayat pesan (`?sender`, `?direction`) |
| GET | `/whatsapp/messages/:id/media` | Pengguna terautentikasi | Lampiran privat (foto dari pelanggan) |
| POST | `/whatsapp/send` | Pengguna terautentikasi | Kirim pesan manual |

Status pesanan: `BARU`, `DIKONFIRMASI`, `DIPROSES`, `SELESAI`, `DIBATALKAN`.

### POST `/whatsapp/webhook`

Dipanggil oleh Fonnte (POST saja). Wajib membalas `200`; Fonnte mengulang kirim hingga 15x/menit bila bukan 200, sehingga server membalas lebih dulu dan memproses pesan setelahnya. Payload yang dipakai: `device`, `sender`, `name`, `message`, `timestamp`, `inboxid`, `url`, `filename`, `extension`.

Keamanan: Fonnte belum menyediakan signature, jadi keaslian pemanggil diverifikasi lewat `?token=<WA_WEBHOOK_SECRET>`. Bila `WA_WEBHOOK_SECRET` kosong, endpoint mengembalikan `404` (dinonaktifkan). Percobaan ulang pesan yang sama diabaikan lewat kunci unik.

### POST `/whatsapp/orders/:id/convert`

Mengubah draf pesanan menjadi transaksi. Semua item harus memakai produk dari katalog dan metode pembayaran harus ditentukan; harga serta total dihitung ulang di server dari katalog. `422` bila item belum lengkap atau metode bayar kosong; `409` bila pesanan sudah dikonversi atau dibatalkan.

## Catatan

Layanan klasifikasi maksud pesan (FastAPI) berada di `services/message-classifier/` dan bersifat opsional: bila `AI_SERVICE_URL` kosong atau layanan mati, chatbot tetap berjalan memakai seluruh konteks depot. Fitur AI aktif hanya jika `OPENROUTER_API_KEY` diisi; tanpa kunci tersebut endpoint chat mengembalikan `503 AI_NOT_CONFIGURED`.