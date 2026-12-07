# Alur Pemesanan Pelanggan, Pembayaran QRIS, & Prediksi ETA

Dokumen ini merangkum siklus hidup lengkap pesanan di **Depot Air Minum Tirta Mandiri**, dari masuknya pesanan hingga selesai menjadi transaksi keuangan resmi.

---

## 1. Sumber Masuk Pesanan (Omnichannel)

Semua saluran bermuara pada model `Order` yang sama di PostgreSQL:

| Sumber | Cara Masuk | Keterangan |
|---|---|---|
| **Web Publik** (`/pesan`) | Pelanggan mengisi keranjang, tipe antar (`PICKUP`/`DELIVERY`), & metode bayar via `POST /api/public/orders` | Menghasilkan `orderNumber` + `accessToken` untuk halaman status `/pesanan-status` |
| **Bot Telegram** (`/api/telegram/webhook`) | Chat ke bot Telegram Depot (mode `rules` atau `ai` LangGraph `create_order_draft`) | Mendukung pengiriman gambar QRIS otomatis + unggah foto bukti bayar langsung di chat |
| **Bot WhatsApp** (`/api/whatsapp/webhook`) | Pesan masuk dari Fonnte diuraikan (`order-parser.js` atau `create_order_draft`) | Membuat draf `WhatsappOrder` / `Order` otomatis + dukungan *human handover* ke admin |
| **Kasir / Admin** | Input manual dari dashboard `Pesanan` atau `Transaksi Baru` | Untuk pesanan telepon atau pembelian di tempat |
| **Langganan Berkala** | Jadwal berulang (`Subscription`, interval 1–90 hari) | Dijalankan staff/owner melalui `POST /api/subscriptions/:id/run` |

---

## 2. Estimasi Waktu Pengantaran (ML Delivery ETA)

Untuk pesanan `DELIVERY`:
1. Frontend atau Agen LangGraph memanggil `POST /api/public/delivery-eta` (atau tool `estimate_delivery_eta`) dengan parameter jarak (`distanceKm`), kondisi cuaca (`Clear`, `Rainy`, `Foggy`, `Windy`, `Snowy`), perkiraan waktu/lalu lintas, kendaraan, dan jumlah galon.
2. Backend meneruskan permintaan ke layanan FastAPI **`POST /predict-delivery-eta`** yang memakai model **Ridge Regression** (MAE `6.068` menit).
3. Apabila layanan ML eksternal belum aktif/timeout, backend otomatis memakai formula fallback deterministik berbasis jarak dan beban kuantitas agar layanan pemesanan tetap responsif.

---

## 3. Status Pesanan & Siklus Hidup

```text
BARU ──▶ DIKONFIRMASI ──▶ DIPROSES ──▶ SELESAI ──▶ (otomatis dibuat/ditautkan Transaction)
 │            │              │
 └────────────┴──────────────┴──────────▶ DIBATALKAN (mencatat reason, tidak masuk omzet)
```

Setiap perubahan status:
- Tercatat pada riwayat `OrderEvent` (aktor `CUSTOMER`, `STAFF`, atau `SYSTEM`).
- Memicu notifikasi status keluar ke pelanggan (`src/lib/order-notify.js`) lewat Telegram (jika pesanan berasal dari Telegram atau `ORDER_NOTIFY_TELEGRAM=true`) dan/atau WhatsApp (jika `FONNTE_TOKEN` dikonfigurasi).

---

## 4. Pembayaran: Tunai (COD), QRIS Statis Kustom, & Opsional SumoPod

Pelanggan memilih `TUNAI` (bayar di tempat) atau `NON_TUNAI`:

1. **QRIS Statis Depot (Aktif Default):**
   - Owner dapat mengunggah foto QRIS toko dan nama pemilik (`A/N`) lewat dashboard **Informasi Depot** (`POST /api/depot-profile/qris`) atau mereset ke bawaan (`DELETE /api/depot-profile/qris`).
   - Gambar disimpan aman di database (`DepotProfile.qrisImageDataUrl`) dan disajikan publik melalui `GET /api/public/qris.png`.
   - Barcode QRIS tampil otomatis di halaman `/pesan`, `/pesanan-status`, balasan chatbot LangGraph, serta dikirim langsung sebagai foto di **Bot Telegram** saat pelanggan memesan non-tunai.
2. **Pembayaran QRIS Otomatis via SumoPod (Opsional):**
   - Apabila `SUMOPOD_API_KEY` diisi, pelanggan atau kasir juga dapat membuat tautan bayar dinamis (`POST /api/public/orders/:orderNumber/pay` atau `POST /api/orders/:id/pay`). Webhook `payment.completed` otomatis mengubah `paymentStatus` menjadi `LUNAS`.

---

## 5. Unggah Bukti Transfer & Asisten Vision AI (OCR)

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

## 6. Pesanan Ulang & Langganan

Dari halaman status pesanan (`/pesanan-status?token=...`):
- **Pesan Lagi:** `POST /api/public/orders/:orderNumber/repeat` menyalin item pesanan lama, namun **menghitung ulang seluruh harga dan ongkir dari katalog aktif saat ini**.
- **Aktifkan Langganan:** `POST /api/public/orders/:orderNumber/subscribe` mendaftarkan jadwal pengantaran berkala (setiap 1–90 hari).

---

## 7. Aturan Keamanan & Bisnis yang Dijaga

- **Harga dan total dihitung 100% di server** dari katalog database; angka harga dari klien/chat tidak pernah dipercaya mentah-mentah.
- **Pelindungan privasi pelanggan:** Halaman status memakai `accessToken` acak (capability token) pada query `?token=`; pencarian publik (`/public/orders/lookup`) mewajibkan kecocokan pasangan `orderNumber` + `customerPhone`.
- **Ongkos kirim rupiah vs ETA ML:** Ongkos kirim dalam rupiah (`ORDER_DELIVERY_FEE`, bawaan `Rp 5.000` khusus `DELIVERY`) dikendalikan server secara konsisten, sementara estimasi waktu tempuh dalam **menit** dihitung oleh model Machine Learning (`Ridge`).
