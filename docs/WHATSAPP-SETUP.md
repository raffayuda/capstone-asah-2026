# Menyambungkan WhatsApp ke Depot (Fonnte)

Panduan ini untuk menghubungkan nomor WhatsApp depot ke aplikasi sehingga pesanan
pelanggan otomatis masuk ke dashboard.

Fonnte adalah layanan **tidak resmi** yang mengotomasi WhatsApp Web. Artinya:

- Menggunakan **nomor WhatsApp Anda sendiri** (disarankan **nomor sekunder**).
- Ada **risiko nomor diblokir WhatsApp**, dan risiko itu **tidak berkurang**
  walau berlangganan berbayar.
- Jika nomor terblokir, transaksi yang sudah tersimpan di database **tidak
  terpengaruh** — hanya jalur WhatsApp yang berhenti.

---

## Ringkasan alur

```text
Pelanggan kirim WA
        |
        v
   Fonnte (device Anda)
        |  POST webhook
        v
Backend  /api/whatsapp/webhook?token=RAHASIA
        |
        ├── catat pesan ke dashboard
        ├── klasifikasi maksud (opsional, layanan FastAPI)
        ├── jika "pemesanan" -> buat DRAF PESANAN (status BARU)
        └── balas otomatis lewat OpenRouter (konteks resmi depot)
                    |
                    v
   Dashboard -> Pesanan WhatsApp -> staff lengkapi item -> "Jadikan transaksi"
```

---

## Langkah 1 — Siapkan nomor

1. Siapkan nomor WhatsApp (disarankan **nomor sekunder**, bukan nomor utama depot).
2. Nomor boleh WhatsApp biasa maupun WhatsApp Business.

## Langkah 2 — Buat akun & device di Fonnte

1. Daftar/masuk di <https://fonnte.com>.
2. Menu **Device → tambah device**.
3. Beri nama, mis. `Depot Tirta Mandiri`.
4. Salin **token** device (tombol token di daftar device).

> Token ini setara dengan akses penuh mengirim pesan atas nama nomor Anda.
> Jangan dibagikan dan jangan di-commit ke repository.

## Langkah 3 — Hubungkan perangkat (scan QR)

1. Di Fonnte, buka device → **scan QR**.
2. Di HP: **WhatsApp → Pengaturan → Perangkat Tertaut → Tautkan Perangkat**.
3. Scan QR tersebut. Status device harus menjadi **connected**.

## Langkah 4 — Isi environment backend

Edit `backend/.env`:

```dotenv
FONNTE_TOKEN=<token dari Fonnte>
WA_BOT_ENABLED=true
WA_AUTO_ORDER=true
```

Lalu buat **rahasia webhook** (jangan pakai contoh ini):

```bash
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```

```dotenv
WA_WEBHOOK_SECRET=<hasil perintah di atas>
```

Sementara uji coba, `WA_BOT_ENABLED=false` juga boleh: pesan tetap masuk dan
tercatat di dashboard, hanya tidak dibalas otomatis.

## Langkah 5 — Buka backend ke internet

Fonnte memanggil URL Anda dari internet, jadi `localhost` **tidak bisa**.
Pilih salah satu:

- **Uji lokal**: jalankan tunnel, mis.
  ```bash
  npx localtunnel --port 4000
  # atau
  cloudflared tunnel --url http://localhost:4000
  ```
  Salin URL publiknya (mis. `https://xxxx.loca.lt`).
- **Produksi**: deploy backend ke domain HTTPS Anda.

## Langkah 6 — Daftarkan webhook di Fonnte

1. Fonnte → **Device → Edit**.
2. Isi field **Webhook**:
   ```text
   https://<domain-atau-tunnel-anda>/api/whatsapp/webhook?token=<WA_WEBHOOK_SECRET>
   ```
3. Set **Auto read = ON**. ⚠️ Kalau ini OFF, webhook **tidak akan jalan**.
4. **Jangan aktifkan menu Autoreply** di Fonnte — dokumentasi Fonnte menyatakan
   fitur autoreply tidak berfungsi saat webhook dipakai, dan kita membalas dari
   aplikasi sendiri.
5. Simpan.

## Langkah 7 — Uji

1. Kirim pesan dari HP lain ke nomor depot: `berapa harga galon isi ulang?`
   → harus dibalas bot dengan harga dari database.
2. Kirim: `saya mau pesan 2 galon 19 liter, antar ke Jalan Melati 5`
   → harus muncul **Pesanan WhatsApp** baru berstatus **Baru** di dashboard.
3. Kirim foto (bukti transfer) → akan tersimpan sebagai lampiran pada percakapan.
4. Di dashboard: buka **Pesanan WhatsApp → Detail**, lengkapi item, pilih metode
   pembayaran, lalu **Jadikan transaksi**.

Cek cepat konfigurasi:

```bash
curl -s http://localhost:4000/api/whatsapp/status   # butuh sesi login
```

---

## Paket Fonnte dan lampiran

| Kemampuan | Paket |
|---|---|
| Kirim & terima **teks** (termasuk webhook) | Free (kuota terbatas, ada branding) |
| Kirim & terima **gambar/lampiran** (foto bukti transfer) | Paket yang mendukung attachment (per dokumentasi Fonnte: Super/Advanced/Ultra) |

Catatan dari dokumentasi Fonnte:

- Tipe gambar yang didukung: `png`, `jpg`, `jpeg`, `webp`.
- Batas ukuran lampiran: 10 MB (beberapa endpoint menyebut 4 MB).
- Fonnte hanya menyimpan pesan masuk ±3 hari, karena itu lampiran **langsung
  disalin** ke penyimpanan privat server saat webhook diterima.
- Harga paket dapat berubah; cek langsung di <https://fonnte.com>.

## Kalau ada masalah

| Gejala | Kemungkinan penyebab |
|---|---|
| Device tidak menerima pesan | Auto read OFF, atau nomor terputus (scan QR ulang) |
| Webhook tidak dipanggil | URL bukan HTTPS publik, atau server tidak merespons `200` |
| Webhook dipanggil tapi ditolak | `?token=` tidak sama dengan `WA_WEBHOOK_SECRET` (respons `403`) |
| Pesan masuk tapi tidak dibalas | `WA_BOT_ENABLED=false` atau `OPENROUTER_API_KEY` belum diisi |
| Balasan tidak masuk, pesan tetap tercatat | Pengiriman Fonnte gagal (kuota habis / token salah) |
| Lampiran tidak muncul | Paket Fonnte tidak mendukung attachment, atau tipe berkas di luar ketentuan |

## Keamanan yang sudah diterapkan

- Token Fonnte hanya dibaca dari environment, tidak disimpan di database.
- Webhook dilindungi rahasia `WA_WEBHOOK_SECRET` (perbandingan waktu konstan),
  dan endpoint mengembalikan `404` bila rahasia belum diatur.
- Beberapa pesan identik dari Fonnte (percobaan ulang) hanya diproses sekali.
- Lampiran disimpan di folder privat, dibuka hanya oleh pengguna terautentikasi.
- Chat tidak pernah langsung membuat transaksi keuangan.

## Yang belum dikerjakan (butuh persetujuan)

- Notifikasi keluar (mis. "pesanan siap") ke pelanggan.
- Penguraian pesanan menggunakan model bahasa (saat ini heuristik + pemeriksaan staff).
- Pemetaan nomor WhatsApp ke pelanggan tetap/berlangganan.
