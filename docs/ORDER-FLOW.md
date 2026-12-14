# Alur Pemesanan Pelanggan & Pembayaran QRIS

Dokumen ini merangkum siklus hidup lengkap pesanan di **Depot Air Minum Tirta Mandiri**, dari masuknya pesanan hingga selesai menjadi transaksi keuangan resmi.

---

## 1. Sumber Masuk Pesanan (Web, WhatsApp, Telegram & Kasir)

Semua saluran bermuara pada model `Order` yang sama di PostgreSQL:

| Sumber | Cara Masuk | Keterangan |
|---|---|---|
| **Web Publik** (`/pesan`) | Pelanggan mengisi keranjang, tipe antar (`PICKUP`/`DELIVERY`), & metode bayar via `POST /api/public/orders` | Menghasilkan `orderNumber` + `accessToken` untuk halaman status `/pesanan-status` |
| **Bot Telegram** (`/api/telegram/webhook`) | Chat ke bot Telegram Depot (mode `rules` atau `ai` LangGraph `create_order_draft`) | Mendukung pengiriman gambar QRIS otomatis + unggah foto bukti bayar langsung di chat |
| **Bot WhatsApp** (`/api/whatsapp/webhook`) | Pesan masuk dari Fonnte diuraikan (`order-parser.js` atau `create_order_draft`) | Membuat draf `WhatsappOrder` / `Order` otomatis + dukungan *human handover* ke admin |
| **Kasir / Admin** | Input manual dari dashboard `Pesanan` atau `Transaksi Baru` | Untuk pesanan telepon atau pembelian di tempat |
| **Langganan Berkala** | Jadwal berulang (`Subscription`, interval 1–90 hari) | Dijalankan staff/owner melalui `POST /api/subscriptions/:id/run` |

---

## 2. Status Pesanan & Siklus Hidup

```text
BARU ──▶ DIKONFIRMASI ──▶ DIPROSES ──▶ SELESAI ──▶ (otomatis dibuat/ditautkan Transaction)
 │            │              │
 └────────────┴──────────────┴──────────▶ DIBATALKAN (mencatat reason, tidak masuk omzet)
```

Setiap perubahan dan pembaruan detail (`BARU`, `DIKONFIRMASI`, `DIPROSES`, `PESANAN_DIUBAH`, `SELESAI`, `DIBATALKAN`):
- Tercatat pada riwayat `OrderEvent` (aktor `CUSTOMER`, `STAFF`, atau `SYSTEM`).
- Memicu notifikasi status keluar ke pelanggan (`src/lib/order-notify.js`) melalui domain produksi `https://tirta-mandiri.boday.web.id` lewat Telegram (jika pesanan berasal dari Telegram atau `ORDER_NOTIFY_TELEGRAM=true`) dan/atau WhatsApp (jika `FONNTE_TOKEN` dikonfigurasi).
- Pesanan aktif dapat diedit (`PATCH /api/orders/:id`) maupun dihapus (`DELETE /api/orders/:id`) langsung dari daftar maupun detail pesanan di dashboard.

---

## 3. Pembayaran: Tunai (COD), QRIS Statis Kustom, & Opsional SumoPod

Pelanggan memilih `TUNAI` (bayar di tempat) atau `NON_TUNAI`:

1. **QRIS Statis Depot (Aktif Default):**
   - Owner dapat mengunggah foto QRIS toko dan nama pemilik (`A/N`) lewat dashboard **Informasi Depot** (`POST /api/depot-profile/qris`) atau mereset ke bawaan (`DELETE /api/depot-profile/qris`).
   - Gambar disimpan aman di database (`DepotProfile.qrisImageDataUrl`) dan disajikan publik melalui `GET /api/public/qris.png`.
   - Barcode QRIS tampil otomatis di halaman `/pesan`, `/pesanan-status`, balasan chatbot LangGraph, serta dikirim langsung sebagai foto di **Bot Telegram** saat pelanggan memesan non-tunai.
2. **Pembayaran QRIS Otomatis via SumoPod (Opsional):**
   - Apabila `SUMOPOD_API_KEY` diisi, pelanggan atau kasir juga dapat membuat tautan bayar dinamis (`POST /api/public/orders/:orderNumber/pay` atau `POST /api/orders/:id/pay`). Webhook `payment.completed` otomatis mengubah `paymentStatus` menjadi `LUNAS`.

---

## 4. Unggah Bukti Transfer & Asisten Vision AI (OCR)

Untuk pembayaran `NON_TUNAI` via transfer/QRIS statis:
1. Pelanggan mengunggah foto bukti transfer (JPEG/PNG/WebP, maks 5 MB) lewat halaman status `/pesanan-status` atau langsung mengirim foto di chat **Telegram** / **WhatsApp**.
2. Di dashboard **Detail Pesanan**, staf dapat menekan tombol **Analisa Vision AI** (`POST /api/orders/:id/proof/analyze`) yang memanggil `analyzePaymentProof` (`src/lib/ai/vision.js`).
3. Vision AI membaca nominal dan detail struk gambar untuk memberikan status bantuan:
   - `COCOK` — nominal struk sesuai tagihan pesanan
   - `NOMINAL_BEDA` — ada perbedaan angka antara struk dan total tagihan
   - `BUKAN_STRUK` — gambar bukan bukti pembayaran
   - `TIDAK_TERBACA` — foto buram atau tidak terbaca jelas
4. **Keputusan akhir tetap di tangan manusia (`STAFF`/`OWNER`):** Vision AI hanya memberi bantuan rekomendasi; status lunas (`VERIFIED` / `REJECTED`) selalu disahkan secara eksplisit oleh petugas depot melalui `POST /api/orders/:id/proof/verify`.

---

## 5. Pesanan Ulang & Langganan

Dari halaman status pesanan (`/pesanan-status?token=...`):
- **Pesan Lagi:** `POST /api/public/orders/:orderNumber/repeat` menyalin item pesanan lama, namun **menghitung ulang seluruh harga dan ongkir dari katalog aktif saat ini**.
- **Aktifkan Langganan:** `POST /api/public/orders/:orderNumber/subscribe` mendaftarkan jadwal pengantaran berkala (setiap 1–90 hari).

---

## 6. Aturan Keamanan & Bisnis yang Dijaga

- **Harga dan total dihitung 100% di server** dari katalog database; angka harga dari klien/chat tidak pernah dipercaya mentah-mentah.
- **Pelindungan privasi pelanggan:** Halaman status memakai `accessToken` acak (capability token) pada query `?token=`; pencarian publik (`/public/orders/lookup`) mewajibkan kecocokan pasangan `orderNumber` + `customerPhone`.
- **Ongkos kirim server-side:** Ongkos kirim dalam rupiah (`ORDER_DELIVERY_FEE`, bawaan `Rp 5.000` khusus `DELIVERY`) dikendalikan penuh di server secara konsisten.
