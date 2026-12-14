# Dokumentasi API — Depot Air Minum Tirta Mandiri

Seluruh endpoint backend berada di bawah prefix **`/api`**.
Format respons standar:
- Sukses: `{ "data": ... }` (khusus download biner mengembalikan file `.xlsx` atau gambar)
- Error: `{ "error": { "code": "...", "message": "...", "details"?: [...] } }`

Autentikasi sesi dashboard memakai **Better Auth** (HTTP-only session cookie) pada `/api/auth/*`, dengan dua role pengguna: **`OWNER`** dan **`STAFF`**.

---

## 1. Kesehatan Sistem & Autentikasi

| Method | Endpoint | Akses | Keterangan |
|---|---|---|---|
| `GET` | `/api/health` | Publik | Status server, environment, dan autentikasi |
| `*` | `/api/auth/*` | Publik / Sesi | Endpoint Better Auth (`/sign-in/email`, `/get-session`, `/sign-out`, dll.) |

---

## 2. Endpoint Publik Pelanggan (`/api/public/...`)

| Method | Endpoint | Keterangan |
|---|---|---|
| `GET` | `/api/public/products` | Daftar produk/layanan aktif & harga dari database |
| `GET` | `/api/public/depot-profile` | Profil depot publik bila `isPublishedOnWebsite=true` (nama, alamat, WA, jam buka, status QRIS) |
| `GET` | `/api/public/faqs` | Daftar FAQ yang berstatus terbit |
| `GET` | `/api/public/order-config` | Konfigurasi pesan online (`deliveryFee`, `maxDaysAhead`, status pembayaran SumoPod, `qrisMerchantName`, `hasCustomQris`, `qrisVersion`) |
| `GET` | `/api/public/qris.png` | Menyajikan foto QRIS statis milik depot (dari DB jika dikustomisasi Owner, fallback `frontend/public/qris.png`) |
| `POST` | `/api/public/orders` | Membuat pesanan pelanggan baru (rate limited per IP); harga & subtotal dihitung di server |
| `POST` | `/api/public/orders/lookup` | Melacak token akses pesanan dengan mencocokkan `orderNumber` + `customerPhone` |
| `GET` | `/api/public/orders/:orderNumber?token=` | Detail & status terkini pesanan berbasis capability token |
| `GET` | `/api/public/orders/:orderNumber/proof?token=` | Mengambil file foto bukti pembayaran pesanan |
| `POST` | `/api/public/orders/:orderNumber/proof?token=` | Mengunggah foto bukti pembayaran (`multipart/form-data`, field `proof`, JPEG/PNG/WebP maks 5 MB) |
| `POST` | `/api/public/orders/:orderNumber/repeat?token=` | Memesan ulang item pesanan lama dengan perhitungan harga terbaru dari katalog |
| `POST` | `/api/public/orders/:orderNumber/subscribe?token=` | Mengaktifkan jadwal langganan berulang dari pesanan terkait |
| `POST` | `/api/public/orders/:orderNumber/pay?token=` | Membuat tautan QRIS dinamis SumoPod (bila `SUMOPOD_API_KEY` aktif) |
| `POST` | `/api/public/payments/sumopod/webhook` | Webhook pelunasan otomatis SumoPod (dilindungi `X-Webhook-Token` atau signature Svix) |
| `GET` | `/api/public/ai/status` | Kesiapan layanan AI (`engine: "langgraph"`, `enabled`, `classifierConfigured`) |
| `POST` | `/api/public/ai/chat` | Chatbot publik pelanggan (maksimal **500 karakter** per pesan, rate limited per IP) |

---

## 3. Asisten AI LangGraph (`/api/ai/...`)

Chatbot memakai **LangGraph `StateGraph`** (`START -> prepare_context -> agent <-> tools -> END`) di atas **OpenRouter**, dengan klasifikasi maksud opsional (`AI_SERVICE_URL`) dan basis pengetahuan resmi dari database depot.

| Method | Endpoint | Akses | Keterangan |
|---|---|---|---|
| `GET` | `/api/ai/status` | Pengguna login | Info `provider: "openrouter"`, `engine: "langgraph"`, model aktif & sumbernya, status classifier |
| `GET` | `/api/ai/settings` | `OWNER` | Pengaturan efektif (`model`, `temperature`, `maxTokens`, `systemPrompt`) + default env |
| `PATCH` | `/api/ai/settings` | `OWNER` | Ubah `model`, `temperature`, `maxTokens`, atau `systemPrompt` langsung di database |
| `GET` | `/api/ai/models` | `OWNER` | Daftar model OpenRouter (`?search=`, `?limit=`) |
| `POST` | `/api/ai/chat` | Pengguna login | Kirim pesan ke asisten staf (pesan maks **1.000 karakter**, `history` maks 20 item) |
| `GET` | `/api/ai/history` | Pengguna login | Riwayat layanan Gen AI persisten dari tabel `AiInteractionLog` |
| `GET/POST` | `/api/ai/rag/status`, `/api/ai/rag/reindex` | Pengguna login / `OWNER` | Status Vector DB FAISS (`IndexFlatIP`) dan sinkronisasi ulang indeks |
| `GET/POST/DELETE` | `/api/ai/rag/documents` | Pengguna login / `OWNER` | Unggah dokumen PDF/TXT/MD/CSV atau teks untuk Knowledge Base RAG & hapus dokumen |
| `GET` | `/api/ml/overview` | Pengguna login | Proxy status & ringkasan metrik 3 model ML dari layanan FastAPI |

Contoh respons `POST /api/ai/chat` dan `POST /api/public/ai/chat`:

```json
{
  "data": {
    "reply": "Harga isi ulang Galon 19 Liter Rp 6.000 dan Galon 6 Liter Rp 4.000.",
    "engine": "langgraph",
    "model": "openai/gpt-4o-mini",
    "classification": {
      "label": "harga_produk",
      "confidence": 0.94,
      "needsClarification": false,
      "source": "classifier"
    },
    "knowledgeSources": ["produk", "profil"],
    "toolCalls": ["get_depot_catalog"],
    "createdOrder": null,
    "usage": { "promptTokens": 420, "completionTokens": 48, "totalTokens": 468 }
  }
}
```

---

## 4. Manajemen Pesanan, Pelanggan, & Langganan (`/api/orders`, `/api/customers`, `/api/subscriptions`)

| Method | Endpoint | Akses | Keterangan |
|---|---|---|---|
| `GET` | `/api/orders/summary` | Pengguna login | Ringkasan jumlah pesanan per status/sumber |
| `GET` | `/api/orders` | Pengguna login | Daftar pesanan berpaginasi & filter status/pencarian |
| `GET` | `/api/orders/:id` | Pengguna login | Detail lengkap pesanan, item, riwayat event, dan bukti pembayaran |
| `PATCH` | `/api/orders/:id` | Pengguna login | Edit item, jumlah, data pelanggan, penerimaan/ongkir, metode bayar, & catatan pesanan aktif |
| `DELETE` | `/api/orders/:id` | Pengguna login | Hapus pesanan beserta item/event/buktinya (`SetNull` pada riwayat chat terkait) |
| `PATCH` | `/api/orders/:id/status` | Pengguna login | Perbarui status pesanan (`BARU`, `DIKONFIRMASI`, `DIPROSES`, `SELESAI`, `DIBATALKAN`) |
| `POST` | `/api/orders/:id/complete` | Pengguna login | Selesaikan pesanan dan konversi menjadi `Transaction` |
| `POST` | `/api/orders/:id/cancel` | Pengguna login | Batalkan pesanan dengan catatan alasan |
| `POST` | `/api/orders/:id/repeat` | Pengguna login | Duplikasi pesanan pelanggan oleh kasir/admin |
| `POST` | `/api/orders/:id/pay` | Pengguna login | Buat tautan pembayaran QRIS SumoPod oleh staf |
| `GET` | `/api/orders/:id/proof` | Pengguna login | Unduh/tampilkan gambar bukti transfer pesanan |
| `POST` | `/api/orders/:id/proof/analyze` | Pengguna login | Jalankan **Vision AI** untuk membaca struk & membandingkan dengan total tagihan |
| `POST` | `/api/orders/:id/proof/verify` | Pengguna login | Pengesahan manual bukti bayar oleh petugas (`VERIFIED` / `REJECTED` + catatan) |
| `GET` | `/api/customers` | Pengguna login | Daftar pelanggan beserta riwayat ringkas pesanan |
| `GET` | `/api/customers/:id` | Pengguna login | Profil lengkap pelanggan & daftar pesanan |
| `GET` | `/api/subscriptions` | Pengguna login | Daftar langganan pengantaran berkala |
| `POST` | `/api/subscriptions` | Pengguna login | Buat jadwal langganan baru |
| `PATCH` | `/api/subscriptions/:id` | Pengguna login | Perbarui interval/alamat/status aktif langganan |
| `POST` | `/api/subscriptions/:id/run` | Pengguna login | Jalankan jadwal langganan untuk membuat `Order` baru sekarang |

---

## 5. Kualitas Air & Servis Filter (`/api/water-quality/...`)

| Method | Endpoint | Akses | Keterangan |
|---|---|---|---|
| `GET` | `/api/water-quality/overview` | Pengguna login | Statistik terkini air bersih, daftar unit filter, jadwal backwash/ganti, & riwayat pengecekan |
| `POST` | `/api/water-quality/checks` | Pengguna login | Catat pemeriksaan pH/TDS/turbiditas + unggah opsional foto (`photo`) untuk prediksi ML + Vision AI |
| `GET` | `/api/water-quality/checks/:id/photo` | Pengguna login | Tampilkan foto sampel air / filter milik pengecekan terkait |
| `POST` | `/api/water-quality/filters` | Pengguna login | Tambah unit filter baru (`SEDIMENT`, `CARBON`, `RO_MEMBRANE`, `UV_LAMP`) |
| `POST` | `/api/water-quality/filters/:id/service` | Pengguna login | Catat perawatan filter (`BACKWASH` atau `REPLACE`) |

---

## 6. Produk, Transaksi POS, Laporan & AI Insights

| Method | Endpoint | Akses | Keterangan |
|---|---|---|---|
| `GET` | `/api/products` | Pengguna login | Daftar produk aktif/nonaktif |
| `POST` | `/api/products` | `OWNER` | Tambah produk baru (`name`, `price`, `description?`, `isActive?`) |
| `PATCH` | `/api/products/:id` | `OWNER` | Edit harga/status produk (tidak mengubah harga transaksi historis) |
| `GET` | `/api/transactions` | Pengguna login | Daftar transaksi (`STAFF` hanya miliknya); filter `page`, `search`, `from`, `to`, `status`, `paymentMethod` |
| `POST` | `/api/transactions` | Pengguna login | Buat transaksi kasir baru (lunas → `Transaction`, belum lunas → `Order`); total dihitung server |
| `POST` | `/api/transactions/batch` | Pengguna login | Kirim antrean multi-entri kasir sekaligus (`entries[]`) dalam sekali submit |
| `POST` | `/api/transactions/parse-notes` | Pengguna login | Parsing ketik cepat teks maupun scan foto catatan kasir lewat Vision AI OCR |
| `GET` | `/api/transactions/:id` | Pemilik / `OWNER` | Detail satu transaksi |
| `PATCH` | `/api/transactions/:id` | Pemilik / `OWNER` | Edit item, jumlah, pelanggan, penerimaan/ongkir, metode bayar, & catatan transaksi `SELESAI` |
| `DELETE` | `/api/transactions/:id` | Pemilik / `OWNER` | Hapus transaksi secara permanen & lepas relasi pesanan terkait jika ada |
| `POST` | `/api/transactions/:id/payment-proof` | Pemilik / `OWNER` | Unggah bukti transfer transaksi (`proof`, maks 5 MB) |
| `GET` | `/api/transactions/:id/proof` | Pemilik / `OWNER` | Ambil gambar bukti transaksi |
| `POST` | `/api/transactions/:id/cancel` | Pemilik / `OWNER` | Batalkan transaksi (`reason` min 5 karakter) |
| `PATCH` | `/api/transactions/:id/payment-verification` | `OWNER` | Verifikasi bukti pembayaran (`UNVERIFIED` / `VERIFIED` / `REJECTED`) |
| `GET` | `/api/reports/summary` | Pengguna login | Ringkasan omzet & jumlah transaksi |
| `GET` | `/api/reports/daily` | Pengguna login | Rekap satu tanggal (`?date=YYYY-MM-DD`) |
| `GET` | `/api/reports/weekly` | Pengguna login | Rekap 7 hari terakhir |
| `GET` | `/api/reports/range` | `OWNER` | Rekap rentang tanggal maks 366 hari (`?from=&to=`) beserta rincian `daily[]` |
| `GET` | `/api/reports/export` | `OWNER` | Unduh file **Excel (`.xlsx`)** 3 worksheet (`Ringkasan`, `Rekap Harian`, `Transaksi`) |
| `GET` | `/api/reports/ai-insights` | Pengguna login | Analitik Intent Intelligence, Demand Forecasting, dan Customer Repurchase Radar |

---

## 7. Profil Depot, Foto QRIS Statis, FAQ, & Pengguna

| Method | Endpoint | Akses | Keterangan |
|---|---|---|---|
| `GET` | `/api/depot-profile` | Pengguna login | Profil depot beserta metadata status QRIS (`hasCustomQris`, `qrisMerchantName`, `qrisUpdatedAt`) |
| `PATCH` | `/api/depot-profile` | `OWNER` | Ubah informasi depot, jam operasional, `qrisMerchantName`, & `isPublishedOnWebsite` |
| `POST` | `/api/depot-profile/qris` | `OWNER` | Unggah foto QRIS kustom (`multipart/form-data`, field `qris`, PNG/JPEG/WebP maks 2 MB) dengan validasi *magic bytes* |
| `DELETE` | `/api/depot-profile/qris` | `OWNER` | Reset foto QRIS ke default sistem (`frontend/public/qris.png`) |
| `GET/POST` | `/api/faq` | `OWNER` | Baca atau tambah item FAQ |
| `PATCH/DELETE` | `/api/faq/:id` | `OWNER` | Edit atau hapus item FAQ |
| `GET/POST` | `/api/users` | `OWNER` | Daftar atau buat akun `OWNER`/`STAFF` baru |
| `PATCH` | `/api/users/:id` | `OWNER` | Edit nama, role, status aktif, atau kata sandi pengguna |

---

## 8. Kanal WhatsApp & Telegram (`/api/whatsapp/...`, `/api/telegram/...`)

| Method | Endpoint | Akses | Keterangan |
|---|---|---|---|
| `GET/POST` | `/api/whatsapp/webhook` | Rahasia `?token=` | Verifikasi & penerimaan pesan masuk Fonnte (`404` bila `WA_WEBHOOK_SECRET` kosong) |
| `GET` | `/api/whatsapp/status` | Pengguna login | Status koneksi Fonnte, mode balasan (`rules`/`ai`), & kesiapan webhook |
| `PATCH` | `/api/whatsapp/settings` | `OWNER` | Ubah sakelar aktif/nonaktif Bot WhatsApp, `replyMode`, & `autoOrder` |
| `GET/POST` | `/api/whatsapp/orders` | Pengguna login | Antrean & input draf pesanan WhatsApp |
| `GET/PATCH` | `/api/whatsapp/orders/:id` | Pengguna login | Detail & edit draf pesanan WhatsApp |
| `POST` | `/api/whatsapp/orders/:id/convert` | Pengguna login | Konversi draf pesanan WhatsApp menjadi `Transaction` |
| `POST` | `/api/whatsapp/orders/:id/cancel` | Pengguna login | Batalkan draf pesanan WhatsApp |
| `GET` | `/api/whatsapp/messages` | Pengguna login | Riwayat pesan masuk/keluar WhatsApp |
| `GET` | `/api/whatsapp/messages/:id/media` | Pengguna login | Unduh media lampiran pesan WhatsApp |
| `POST` | `/api/whatsapp/send` | Pengguna login | Kirim pesan balasan manual (mengaktifkan *human handover* sementara) |
| `POST` | `/api/telegram/webhook` | Header Secret Token | Penerimaan update Telegram (`x-telegram-bot-api-secret-token`) |
| `GET` | `/api/telegram/status` | Pengguna login | Info bot aktif (`getMe`), mode balasan, & status webhook |
| `PATCH` | `/api/telegram/settings` | `OWNER` | Ubah sakelar aktif/nonaktif Bot Telegram, `replyMode`, & `autoOrder` |
| `GET` | `/api/telegram/messages` | Pengguna login | Log riwayat percakapan Telegram |
| `GET` | `/api/telegram/messages/:id/media` | Pengguna login | Ambil foto lampiran bukti transfer dari Telegram |
| `POST` | `/api/telegram/send` | Pengguna login | Kirim pesan teks manual ke `chatId` pelanggan |
| `POST` | `/api/telegram/set-webhook` | `OWNER` | Daftarkan URL webhook bot ke API Telegram beserta `secret_token` |
