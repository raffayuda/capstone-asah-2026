# Alur Pesanan dan Transaksi

Dokumen ini menjelaskan bagaimana pesanan dari halaman publik, WhatsApp, dan
langganan diproses sampai menjadi transaksi keuangan.

## 1. Prinsip

| Objek | Arti | Sumber |
|---|---|---|
| **Pesanan** | Permintaan pelanggan yang belum tentu menjadi penjualan | Web, WhatsApp, manual, langganan |
| **Transaksi** | Penjualan yang benar-benar terjadi dan masuk laporan | Dibuat saat pesanan diselesaikan |

Pesanan **tidak pernah** langsung membuat transaksi. Pemisahan ini menjaga agar
laporan pemasukan tidak terisi sebelum barang diterima, dan agar pembatalan
pesanan tidak mengotori laporan.

## 2. Status pesanan

```
BARU ──> DIKONFIRMASI ──> DIPROSES ──> SELESAI
  │            │              │
  └────────────┴──────────────┴────> DIBATALKAN
```

| Status | Arti | Aksi berikutnya |
|---|---|---|
| `BARU` | Pesanan masuk, belum diperiksa | Konfirmasi atau batalkan |
| `DIKONFIRMASI` | Stok dan jadwal sudah dicek petugas | Mulai proses |
| `DIPROSES` | Sedang disiapkan atau diantar | Selesaikan |
| `SELESAI` | Sudah menjadi transaksi | Lihat transaksi |
| `DIBATALKAN` | Tidak dilanjutkan, alasan tersimpan | - |

`SELESAI` hanya dapat dicapai lewat tombol **Selesaikan dan buat transaksi**.
Endpoint ubah status menolak `SELESAI` agar tidak ada pesanan selesai tanpa
transaksi.

## 3. Status pembayaran

| Status | Arti |
|---|---|
| `BELUM_BAYAR` | Belum ada pembayaran atau bukti |
| `MENUNGGU_VERIFIKASI` | Bukti sudah diunggah, menunggu owner |
| `LUNAS` | Diverifikasi owner, atau dikonfirmasi petugas saat selesai |

Aturan:

- Pesanan **tunai** dilunasi saat pesanan diselesaikan.
- Pesanan **non-tunai** tidak dapat diselesaikan sebelum bukti diverifikasi,
  kecuali petugas mencentang "pembayaran sudah diterima" (uang diterima di
  tempat).
- Verifikasi bukti hanya dapat dilakukan role `OWNER`.

## 4. Alur pelanggan (tanpa akun)

1. Buka `/pesan`, pilih layanan dan jumlah.
2. Isi nama, nomor WhatsApp, cara terima (ambil atau diantar), alamat bila
   diantar, jadwal opsional, dan metode bayar.
3. Kirim. Server membuat `Order` status `BARU` dengan harga dari katalog dan
   ongkos kirim dari konfigurasi server.
4. Pelanggan diarahkan ke `/pesanan/:orderNumber?token=...`.
5. Bila non-tunai, pelanggan mengunggah bukti dari halaman status.
6. Tombol **Pesan lagi** membuat pesanan baru dari item yang sama.
7. Tombol **Aktifkan** pada langganan membuat jadwal berulang (7/14/30 hari).

Tautan status memakai `accessToken` acak. Nomor pesanan saja tidak cukup untuk
membuka data, sehingga tautan tidak bisa ditebak.

### Pemulihan pesanan (agar tidak hilang)

Pesanan tidak hilang saat pelanggan menutup browser. Ada empat lapis
pemulihan:

1. **Pesan WhatsApp otomatis.** Saat pesanan dibuat dan setiap status berubah,
   server mengirim pesan berisi nomor pesanan dan tautan status ke nomor
   pelanggan (bila `FONNTE_TOKEN` terisi). Pengiriman best-effort: gagal kirim
   tidak membatalkan pesanan.
2. **Penyimpanan perangkat.** Sepuluh pesanan terakhir disimpan di
   `localStorage` dan ditampilkan pada halaman `/pesanan`.
3. **Pencarian manual.** Pelanggan memasukkan nomor pesanan + nomor WhatsApp
   pada `/pesanan`. Server memverifikasi keduanya lalu mengembalikan tautan
   status. Endpoint dibatasi rate per IP dan tidak mengembalikan daftar pesanan
   berdasarkan nomor telepon saja.
4. **Salin dan bagikan.** Halaman status menyediakan tombol salin tautan dan
   bagikan ke WhatsApp.

Batasan: bila pelanggan berganti perangkat, lupa nomor pesanan, dan tidak
menyimpan pesan WhatsApp, pesanan tidak dapat ditemukan tanpa bantuan petugas.
Pencarian berbasis nomor telepon saja sengaja tidak disediakan karena membocorkan
riwayat pelanggan lain.

## 5. Alur petugas (dashboard)

1. Buka **Pesanan**, saring tab `Baru`.
2. Buka detail: periksa item, alamat, jadwal, catatan, dan bukti bayar.
3. **Konfirmasi pesanan** setelah stok dan jadwal dipastikan.
4. **Mulai proses** saat pesanan disiapkan atau diantar.
5. **Selesaikan dan buat transaksi**:
   - total dihitung ulang dari katalog;
   - ongkos kirim ditambahkan sebagai item "Ongkos kirim";
   - transaksi dibuat dengan kasir = petugas yang menyelesaikan;
   - pesanan menjadi `SELESAI` dan tertaut ke transaksi.
6. Bila perlu, **Batalkan** dengan alasan minimal 5 karakter.

Owner dapat memverifikasi atau menolak bukti bayar langsung dari panel
Pembayaran pada detail pesanan.

## 6. Langganan

- Satu langganan menyimpan pelanggan, produk, jumlah, interval, alamat, dan
  `nextRunAt`.
- Langganan **tidak** membuat pesanan otomatis oleh scheduler. Petugas menekan
  **Buat pesanan** saat jatuh tempo agar stok dan jadwal tetap dikonfirmasi
  manusia.
- Setelah pesanan dibuat, `nextRunAt` maju sebesar interval.

## 7. Model data

| Model | Fungsi |
|---|---|
| `Order` | Pesanan, termasuk jenis terima, jadwal, ongkir, status bayar, token akses |
| `OrderItem` | Item pesanan dengan snapshot nama dan harga |
| `OrderEvent` | Jejak status dan aksi, dipakai timeline dashboard dan publik |
| `OrderPaymentProof` | Bukti bayar per pesanan, terpisah dari bukti transaksi |
| `Customer` | Satu baris per nomor telepon, dibuat otomatis |
| `Subscription` | Jadwal langganan berulang |

## 8. Batasan yang disengaja

- Belum ada payment gateway. Verifikasi transfer manual oleh owner.
- Ongkos kirim tetap per pesanan, bukan per kilometer.
- Belum ada akun pelanggan dengan password. Identitas memakai nomor WhatsApp
  dan tautan status bertoken.
- Notifikasi WhatsApp keluar dikirim otomatis saat pesanan dibuat dan saat
  status berubah, selama `FONNTE_TOKEN` terisi dan `ORDER_NOTIFY_WHATSAPP`
  tidak diisi `false`. Bila Fonnte tidak aktif, pesanan tetap berjalan dan
  pelanggan memakai halaman `/pesanan` untuk melacak.
