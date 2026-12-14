# Panduan Setup Bot WhatsApp & Telegram Terintegrasi

Depot Air Minum Tirta Mandiri mendukung **dua kanal chat pelanggan** terintegrasi:
1. **Telegram Bot** (`TELEGRAM_BOT_TOKEN`) — mendukung penuh pengiriman foto barcode QRIS dan penerimaan foto bukti bayar secara gratis via Telegram Bot API.
2. **WhatsApp Bot** (`FONNTE_TOKEN` via Fonnte) — terhubung ke nomor WhatsApp bisnis depot, lengkap dengan ekstraksi pesanan, penguraian NLP, mode AI LangGraph, dan *human handover*.

---

## 1. Alur Pesan & Dua Mode Balasan

Baik bot WhatsApp maupun Telegram mendukung dua mode operasi yang dikendalikan melalui variabel environment (`WA_REPLY_MODE` dan `TELEGRAM_REPLY_MODE`):

```text
Pesan Masuk Pelanggan (WhatsApp / Telegram)
   │
   ├──► Anti-loop, cek duplicate id, & cek Human Handover
   │
   ├──► Ekstraksi draf order berkesinambungan (jika ada detail produk/alamat/metode bayar)
   │
   ├── Mode `rules` (hemat biaya, tanpa panggilan LLM)
   │      └──► Klasifikasi Intent (AI_SERVICE_URL) + pencocokan rule harga/jam/FAQ dari DB
   │
   └── Mode `ai` (Agentic Chatbot)
          └──► LangGraph StateGraph (OpenRouter + 4 Tools: katalog, kualitas air, status order, buat draf)
```

---

## 2. Konfigurasi WhatsApp (Fonnte)

### Persiapan Akun Fonnte
1. Daftar/masuk di dashboard Fonnte, tambahkan **Device**, dan pindai QR dari nomor WhatsApp khusus depot.
2. Catat **Token** perangkat dan aktifkan fitur webhook di perangkat Fonnte.

### Variabel Environment Backend (`backend/.env`)

```env
FONNTE_TOKEN=token_device_fonnte
WA_BOT_ENABLED=true
WA_REPLY_MODE=rules        # "rules" (gratis & cepat) atau "ai" (LangGraph + OpenRouter)
WA_AUTO_ORDER=true
WA_WEBHOOK_SECRET=rahasia_acak_minimal_32_karakter
WA_DEVICE=08xxxxxxxxxx     # Pengaman anti-loop agar bot tidak membalas nomor sendiri
```

Buat secret acak dengan Node.js:

```bash
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```

### Daftarkan Webhook di Fonnte

Arahkan **Webhook URL** pada dashboard Fonnte ke:

```text
https://tirta-mandiri.boday.web.id/api/whatsapp/webhook?token=<WA_WEBHOOK_SECRET>
```

---

## 3. Konfigurasi Bot Telegram (Gratis + Mendukung Foto QRIS & Struk)

1. Buat bot di `@BotFather` lalu salin token ke `TELEGRAM_BOT_TOKEN`.
2. Isi variabel environment:
   ```env
   TELEGRAM_BOT_TOKEN=123456:ABC...
   TELEGRAM_BOT_ENABLED=true
   TELEGRAM_REPLY_MODE=ai          # atau "rules"
   TELEGRAM_AUTO_ORDER=true
   TELEGRAM_WEBHOOK_SECRET=secret_acak_telegram
   ORDER_NOTIFY_TELEGRAM=true
   ```
3. Daftarkan webhook Telegram secara langsung dari dashboard Owner (**Menu Bot Telegram**) atau memanggil endpoint terautentikasi:
   - `POST /api/telegram/set-webhook` dengan body `{"url": "https://tirta-mandiri.boday.web.id/api/telegram/webhook"}`.
   - Server akan mendaftarkan `secret_token` ke Telegram (`x-telegram-bot-api-secret-token`).

Keunggulan kanal Telegram saat ini:
- Ketika pelanggan memesan metode `NON_TUNAI`, bot dapat langsung mengirimkan **foto barcode QRIS statis** terbaru milik depot.
- Ketika pelanggan membalas dengan mengirimkan **foto struk bukti bayar**, webhook langsung mengunduh berkas via `getFile` dan menautkannya ke pesanan untuk diverifikasi petugas menggunakan bantuan **Vision AI OCR**.

---

## 4. Fitur Operasional & Keamanan yang Sudah Berjalan

- **Proteksi Webhook:** Webhook Fonnte memeriksa token konstan-waktu (`WA_WEBHOOK_SECRET`), sedangkan Telegram memeriksa header `x-telegram-bot-api-secret-token` (`TELEGRAM_WEBHOOK_SECRET`). Jika secret kosong, endpoint otomatis mengembalikan `404`.
- **Anti-Loop & Idempotency:** Pesan identik yang dikirim ulang oleh provider tidak diproses dua kali; balasan per menit per nomor dibatasi (`WA_MAX_REPLIES_PER_MINUTE`).
- **Human Handover & Continuous Extraction:** Bila admin manusia ikut membalas percakapan dari dashboard WhatsApp (`POST /api/whatsapp/send`), bot otomatis berhenti menimpali sementara (*human handover*), namun ekstraksi pesanan ke dashboard tetap berjalan rapi.
- **Notifikasi Status Pesanan Keluar (`order-notify.js`):** Ketika status pesanan diperbarui petugas (`BARU` -> `DIKONFIRMASI` / `DIPROSES` / `SELESAI`), sistem otomatis mengirimkan notifikasi pembaruan ke WhatsApp/Telegram pelanggan (*best-effort*).
- **Verifikasi Bukti Transfer Berbantuan Vision AI:** Petugas dapat menganalisa lampiran foto bukti pembayaran menggunakan Vision AI (`analyzePaymentProof`) untuk mencocokkan nominal dengan tagihan, sebelum mengesahkan transaksi secara manual.
- **Keamanan:** Chat dari kanal mana pun tidak pernah langsung membuat transaksi keuangan final tanpa konfirmasi/verifikasi petugas depot; seluruh file lampiran WA & Telegram disimpan di folder privat dan hanya bisa dibuka oleh pengguna dashboard yang terautentikasi (`GET /api/whatsapp/messages/:id/media` & `GET /api/telegram/messages/:id/media`).
