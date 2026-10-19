# PRD — Aplikasi Digitalisasi Depot Air Minum Tirta Mandiri

**Versi:** 1.0  
**Tujuan:** Spesifikasi teknis dan fungsional untuk AI Coding Agent  
**Status:** Draft implementasi

---

## 1. Instruksi Utama untuk AI Coding Agent

Bangun aplikasi berdasarkan PRD ini. Sebelum mulai menulis kode, lakukan hal berikut:

1. Periksa repository yang tersedia, struktur proyek, framework, package manager, dan fitur yang sudah ada.
2. Pertahankan implementasi yang masih relevan. Jangan mengganti struktur proyek tanpa alasan yang jelas.
3. Jika repository masih kosong, gunakan stack teknologi yang direkomendasikan dalam dokumen ini.
4. Implementasikan fitur P0 terlebih dahulu sampai berfungsi secara end-to-end.
5. Jangan membuat tombol, form, grafik, atau halaman yang hanya berupa tampilan tanpa fungsi nyata.
6. Jangan mengarang informasi bisnis seperti alamat, nomor telepon, harga, dan jam operasional depot.
7. Jangan membuat data transaksi, hasil prediksi AI, atau status pembayaran palsu seolah-olah berasal dari sistem nyata.
8. Gunakan environment variables untuk menyimpan kredensial dan API key.
9. Jalankan migration, lint, test, dan build setelah implementasi. Perbaiki error yang ditemukan.
10. Dokumentasikan cara instalasi, konfigurasi, dan menjalankan aplikasi.
11. Jangan mengimplementasikan fitur opsional sebelum fitur MVP stabil.
12. Jika ada keputusan penting yang belum jelas, catat sebagai asumsi atau pertanyaan terbuka. Jangan diam-diam mengubahnya menjadi kebutuhan final.

## 2. Ringkasan Produk

Aplikasi ini dikembangkan untuk mendukung digitalisasi operasional Depot Air Minum Tirta Mandiri.

Fokus utama aplikasi adalah membantu operasional depot melalui pencatatan transaksi yang terstruktur, penyimpanan bukti pembayaran non-tunai, rekap pemasukan, dan penyediaan informasi depot secara digital.

### 2.1 Masalah yang Ingin Diselesaikan

- Pencatatan transaksi harian perlu dibuat lebih terstruktur.
- Bukti pembayaran non-tunai yang dikirim melalui WhatsApp berisiko tercecer atau sulit ditemukan kembali.
- Pemilik membutuhkan rekap transaksi dan pemasukan harian maupun mingguan.
- Informasi dasar depot perlu tersedia secara digital dan mudah diperbarui.

### 2.2 Tujuan Aplikasi

- Mempermudah petugas dalam mencatat transaksi.
- Menghubungkan bukti pembayaran dengan transaksi yang tepat.
- Memudahkan pemilik memantau pemasukan dan transaksi.
- Menyediakan laporan yang dihitung berdasarkan data aktual.
- Menyediakan halaman informasi depot yang dapat dikelola tanpa mengubah kode program.

### 2.3 Target Pengguna

- Pemilik depot.
- Petugas atau kasir depot.
- Pelanggan yang mengakses informasi publik depot.

### 2.4 Indikator Keberhasilan

- Petugas dapat mencatat transaksi dengan satu atau lebih item.
- Transaksi non-tunai dapat menyimpan bukti pembayaran.
- Pemilik dapat melihat laporan berdasarkan rentang tanggal.
- Nilai laporan konsisten dengan data transaksi.
- Data internal tidak dapat diakses oleh pengguna yang tidak berwenang.

## 3. Ruang Lingkup

### 3.1 P0 — MVP Wajib

Fitur berikut wajib diprioritaskan:

- Autentikasi pengguna internal.
- Hak akses berdasarkan role.
- Pengelolaan produk atau layanan dan harga.
- Pencatatan transaksi.
- Pemilihan metode pembayaran tunai atau non-tunai.
- Upload bukti pembayaran non-tunai.
- Daftar, detail, pencarian, dan filter transaksi.
- Dashboard ringkasan.
- Laporan harian dan mingguan.
- Pengelolaan informasi publik depot.
- Validasi input, error handling, loading state, dan empty state.
- Dokumentasi setup dan penggunaan.

### 3.2 P1 — Fitur Tambahan

Dikerjakan setelah MVP stabil dan jika sesuai kebutuhan:

- Pengelolaan FAQ.
- Chatbot informasi depot.
- Integrasi dengan layanan model AI.
- Ekspor laporan ke CSV.

### 3.3 P2 — Fitur Bersyarat

Fitur berikut belum dianggap sebagai kebutuhan final:

- Pemesanan online oleh pelanggan.
- Antrean pesanan.
- Estimasi waktu pengantaran.
- Notifikasi WhatsApp menggunakan Fonnte.
- Penerimaan pesan WhatsApp secara otomatis melalui webhook.
- Integrasi bank atau payment gateway.
- Verifikasi bukti pembayaran otomatis.
- Prediksi berbasis machine learning.

Implementasikan fitur P2 hanya setelah pemilik mengonfirmasi kebutuhan, alur bisnis, ketersediaan data, serta biaya dan batasan layanan yang digunakan.

## 4. Role dan Hak Akses

### 4.1 Owner

Pemilik memiliki hak akses untuk:

- Melihat dashboard dan seluruh transaksi.
- Mengelola produk atau layanan dan harga.
- Melihat detail transaksi dan bukti pembayaran.
- Melihat laporan pemasukan.
- Mengelola informasi publik depot.
- Mengelola FAQ jika fitur FAQ diaktifkan.
- Mengelola pengguna internal jika diperlukan.

### 4.2 Staff/Kasir

Petugas memiliki hak akses untuk:

- Login dan logout.
- Melihat produk atau layanan aktif.
- Membuat transaksi.
- Mengunggah bukti pembayaran.
- Melihat transaksi sesuai kebijakan akses yang ditetapkan.

Petugas tidak boleh mengelola akun owner atau konfigurasi sistem yang hanya diperuntukkan bagi pemilik.

### 4.3 Pelanggan Publik

Pelanggan dapat:

- Melihat informasi depot.
- Melihat layanan dan harga yang dipublikasikan.
- Membaca FAQ jika tersedia.

Pelanggan tidak memiliki akses ke dashboard internal, laporan, data transaksi, atau bukti pembayaran.

Pendaftaran akun pelanggan tidak diperlukan untuk MVP.

## 5. Stack Teknologi

Jika repository belum memiliki stack yang ditetapkan, gunakan:

| Komponen | Teknologi |
|---|---|
| Frontend | React + Vite |
| Bahasa frontend | JavaScript |
| Styling | Tailwind CSS |
| Komponen UI | shadcn/ui |
| Backend | Node.js + Express.js |
| Bahasa backend | JavaScript |
| Database | PostgreSQL |
| ORM | Prisma |
| Layanan model AI | Python + FastAPI, jika diperlukan |
| Penyimpanan bukti | Object storage privat atau storage yang sesuai dengan lingkungan deployment |

Jangan menambahkan layanan berbayar tanpa menjelaskan kebutuhan, alternatif, dan potensi biayanya.

Jika repository sudah menggunakan stack lain yang relevan, evaluasi terlebih dahulu sebelum melakukan migrasi teknologi.

### 5.1 Struktur Proyek yang Disarankan

```text
depot-tirta-mandiri/
├── apps/
│   ├── web/
│   │   └── React + Vite
│   └── api/
│       └── Express.js
├── services/
│   └── ai-service/
│       └── Python + FastAPI
├── prisma/
│   └── schema.prisma
├── docs/
│   └── API.md
├── .env.example
└── README.md
```

Folder `services/ai-service/` hanya digunakan jika layanan AI terpisah benar-benar dibutuhkan.

## 6. Kebutuhan Fungsional

### FR-01 — Autentikasi

Sistem harus menyediakan:

- Login pengguna internal.
- Logout.
- Endpoint untuk mengetahui pengguna yang sedang login.
- Pengecekan autentikasi pada seluruh endpoint privat.
- Pengecekan role pada setiap endpoint yang membutuhkan pembatasan akses.
- Mekanisme aman untuk membuat akun owner pertama.

Ketentuan keamanan:

- Password harus disimpan dalam bentuk hash.
- Jangan menyediakan pendaftaran akun internal secara publik.
- Jangan menyimpan kredensial sensitif dalam repository.
- Gunakan mekanisme sesi atau token yang aman dan konsisten.

### FR-02 — Pengelolaan Produk atau Layanan

Owner dapat:

- Menambahkan produk atau layanan.
- Mengubah nama, deskripsi, dan harga.
- Mengaktifkan atau menonaktifkan produk.
- Melihat daftar produk dan layanan.

Data minimal:

- ID.
- Nama.
- Deskripsi opsional.
- Harga.
- Status aktif.
- Waktu pembuatan dan pembaruan.

Aturan:

- Harga tidak boleh negatif.
- Produk nonaktif tidak dapat ditambahkan ke transaksi baru.
- Perubahan harga tidak boleh mengubah harga historis transaksi yang sudah tercatat.

### FR-03 — Pencatatan Transaksi

Petugas dapat membuat transaksi dengan satu atau lebih item.

Setiap transaksi minimal menyimpan:

- ID transaksi.
- Nomor transaksi unik.
- Waktu transaksi.
- Petugas yang mencatat.
- Daftar item.
- Kuantitas setiap item.
- Harga satuan ketika transaksi dibuat.
- Subtotal setiap item.
- Total transaksi.
- Metode pembayaran.
- Status transaksi.
- Catatan opsional.
- Waktu pembuatan dan pembaruan.

Metode pembayaran:

- `TUNAI`
- `NON_TUNAI`

Status transaksi minimal:

- `SELESAI`
- `DIBATALKAN`

Aturan bisnis:

1. Total transaksi harus dihitung dan divalidasi di backend.
2. Backend tidak boleh mempercayai total yang dikirim oleh frontend.
3. Simpan data transaksi dan seluruh item dalam satu database transaction.
4. Nomor transaksi harus unik, termasuk ketika beberapa petugas membuat transaksi bersamaan.
5. Gunakan integer Rupiah atau tipe database yang tepat untuk menyimpan uang. Hindari floating-point untuk perhitungan uang.
6. Simpan snapshot nama produk dan harga satuan agar histori tetap konsisten.
7. Transaksi tidak boleh dihapus permanen melalui antarmuka. Gunakan pembatalan dengan alasan dan catat pelakunya.
8. Gunakan zona waktu `Asia/Jakarta` untuk tampilan dan perhitungan periode laporan.

### FR-04 — Bukti Pembayaran Non-Tunai

Petugas dapat mengunggah foto bukti pembayaran yang terkait dengan transaksi.

Format file yang diizinkan:

- JPEG.
- PNG.
- WebP.

Ketentuan:

- Tetapkan batas ukuran file yang masuk akal dan dokumentasikan.
- Validasi ukuran dan tipe file di backend.
- Simpan bukti di lokasi privat.
- Jangan menggunakan URL publik permanen untuk bukti pembayaran.
- Akses file harus memerlukan autentikasi dan otorisasi atau signed URL yang memiliki masa berlaku.
- Catat siapa yang mengunggah dan kapan file diunggah.
- Tampilkan bukti pada halaman detail transaksi jika tersedia.
- Jika bukti belum tersedia, tampilkan status yang jelas.

**Penting:** Mengunggah bukti pembayaran tidak otomatis berarti pembayaran telah diverifikasi.

Jika aplikasi menyediakan verifikasi oleh owner, pisahkan status verifikasi pembayaran dari status transaksi.

### FR-05 — Daftar dan Detail Transaksi

Halaman daftar transaksi harus menyediakan:

- Pagination.
- Pencarian berdasarkan nomor transaksi.
- Filter berdasarkan tanggal.
- Filter berdasarkan petugas.
- Filter metode pembayaran.
- Filter status transaksi.

Halaman detail harus menampilkan:

- Nomor transaksi.
- Waktu transaksi.
- Petugas.
- Daftar item.
- Kuantitas.
- Harga satuan.
- Subtotal.
- Total.
- Metode pembayaran.
- Status transaksi.
- Catatan.
- Bukti pembayaran jika tersedia.

Semua data harus berasal dari backend dan database, bukan array statis di frontend.

### FR-06 — Dashboard

Dashboard menampilkan ringkasan yang dihitung dari data aktual, misalnya:

- Jumlah transaksi hari ini.
- Total transaksi selesai.
- Total transaksi tunai.
- Total transaksi non-tunai.
- Jumlah transaksi dibatalkan.
- Transaksi terbaru.

Aturan:

- Angka harus berasal dari database.
- Jika belum ada data, tampilkan nilai nol dan empty state.
- Jangan menampilkan data demo sebagai data produksi.
- Pastikan ringkasan menggunakan aturan perhitungan yang sama dengan halaman laporan.

### FR-07 — Laporan Harian dan Mingguan

Owner dapat melihat laporan berdasarkan tanggal atau rentang tanggal.

Sediakan pilihan cepat:

- Hari ini.
- Tujuh hari terakhir.
- Bulan berjalan.

Informasi laporan minimal:

- Jumlah transaksi selesai.
- Total nilai transaksi selesai.
- Total tunai.
- Total non-tunai.
- Jumlah transaksi dibatalkan.
- Nilai pembayaran non-tunai yang belum diverifikasi, jika fitur verifikasi diaktifkan.

Aturan:

- Transaksi dibatalkan tidak dihitung sebagai pemasukan.
- Jika verifikasi pembayaran diterapkan, pisahkan nilai transaksi dari nilai pembayaran yang sudah diverifikasi.
- Perhitungan dan agregasi dilakukan di backend/database.
- Batas hari mengikuti zona waktu `Asia/Jakarta`.
- Jika ekspor CSV tersedia, hasil ekspor harus mengikuti filter dan hak akses yang sama.

### FR-08 — Informasi Publik Depot

Sediakan halaman publik untuk menampilkan informasi depot.

Owner dapat mengelola data seperti:

- Nama depot.
- Deskripsi.
- Alamat.
- Kontak.
- Jam operasional.
- Daftar layanan.
- Harga yang dipublikasikan.

Jangan mengisi data faktual yang belum diketahui dengan informasi karangan. Sediakan form pengaturan atau placeholder yang jelas.

Informasi yang tidak ditandai untuk publik tidak boleh ditampilkan di halaman pelanggan.

### FR-09 — FAQ dan Chatbot (P1)

Jika fitur ini diaktifkan:

- Owner dapat membuat, mengubah, dan menghapus FAQ.
- FAQ dapat ditandai untuk ditampilkan atau disembunyikan.
- Chatbot hanya menjawab berdasarkan informasi yang disediakan dan disetujui.
- Jika jawaban tidak tersedia, chatbot harus menyampaikan keterbatasannya dan menyarankan pelanggan menghubungi depot.
- Chatbot tidak boleh membuat transaksi, mengonfirmasi pembayaran, atau mengubah data operasional.
- Jika menggunakan Gemini API, panggilan harus dilakukan dari backend.
- API key tidak boleh dikirim ke frontend.
- Tangani timeout, rate limit, kegagalan API, dan batas biaya.
- Hindari mengirim informasi pribadi atau bukti pembayaran kepada model AI tanpa kebutuhan dan perlindungan yang jelas.

### FR-10 — Integrasi Layanan Model AI

Fitur ini bersifat opsional dan harus mengikuti use case AI yang benar-benar disepakati tim capstone.

Jika model disajikan melalui FastAPI:

- Backend Express bertindak sebagai perantara.
- Alamat layanan dikonfigurasi melalui `AI_SERVICE_URL`.
- Input dan output mengikuti kontrak model yang benar-benar dibangun.
- Dokumentasikan preprocessing, dataset, evaluasi, keterbatasan, dan versi model.
- Jangan membuat prediksi atau confidence score palsu.
- Jika layanan AI gagal, transaksi dan fungsi utama aplikasi harus tetap berjalan.
- Jika belum ada model yang siap digunakan, tampilkan fitur sebagai belum aktif, bukan berpura-pura sudah berfungsi.

Contoh endpoint `POST /predict` hanya boleh digunakan setelah skema input dan output disesuaikan dengan model aktual.

## 7. Daftar Halaman

### 7.1 Halaman Publik

| Route | Fungsi |
|---|---|
| `/` | Beranda dan ringkasan informasi depot |
| `/layanan` | Daftar layanan dan harga yang dipublikasikan |
| `/faq` | FAQ, jika diaktifkan |
| `/login` | Login pengguna internal |

### 7.2 Dashboard Internal

| Route | Fungsi |
|---|---|
| `/dashboard` | Ringkasan operasional |
| `/dashboard/transaksi` | Daftar dan pencarian transaksi |
| `/dashboard/transaksi/baru` | Form transaksi baru |
| `/dashboard/transaksi/:id` | Detail transaksi |
| `/dashboard/laporan` | Laporan harian dan mingguan |
| `/dashboard/layanan` | Pengelolaan produk/layanan |
| `/dashboard/informasi-depot` | Pengelolaan informasi publik |
| `/dashboard/faq` | Pengelolaan FAQ, jika diaktifkan |
| `/dashboard/pengguna` | Pengelolaan pengguna, jika diperlukan |

Jangan menampilkan halaman atau tombol yang belum terhubung ke fungsi backend yang nyata.

## 8. Panduan UI/UX

Gunakan **shadcn/ui** sebagai basis komponen UI.

Karakter desain:

- Modern.
- Bersih.
- Profesional.
- Mudah dipahami oleh petugas non-teknis.
- Responsif pada desktop, tablet, dan ponsel.
- Fokus pada efisiensi pencatatan transaksi.

Panduan implementasi:

1. Gunakan layout dashboard dengan navigasi yang konsisten.
2. Prioritaskan form transaksi yang cepat digunakan.
3. Gunakan tabel yang mudah dibaca untuk daftar transaksi.
4. Gunakan label status yang jelas.
5. Gunakan warna netral dengan satu warna aksen utama.
6. Hindari gradient berlebihan, dekorasi berisik, dan elemen yang tidak membantu pekerjaan.
7. Gunakan komponen shadcn/ui seperti Button, Input, Select, Card, Table, Dialog, AlertDialog, Badge, Sidebar, Tabs, Skeleton, dan toast.
8. Gunakan format mata uang Rupiah dan format tanggal Indonesia.
9. Minta konfirmasi sebelum membatalkan transaksi.
10. Tampilkan pesan validasi yang spesifik.
11. Sediakan loading, error, dan empty state.
12. Perhatikan kontras, label input, fokus keyboard, dan aksesibilitas.
13. Hindari animasi yang memperlambat pekerjaan kasir.

## 9. Model Data

Sesuaikan skema dengan repository, tetapi pertahankan integritas data berikut.

### User

- `id`
- `name`
- `email` atau username
- `passwordHash`
- `role`
- `isActive`
- `createdAt`
- `updatedAt`

Role: `OWNER` dan `STAFF`.

### Product

- `id`
- `name`
- `description`
- `price`
- `isActive`
- `createdAt`
- `updatedAt`

### Transaction

- `id`
- `transactionNumber`
- `cashierId`
- `paymentMethod`
- `status`
- `totalAmount`
- `notes`
- `createdAt`
- `updatedAt`
- Informasi pembatalan, termasuk alasan, pelaku, dan waktu.

### TransactionItem

- `id`
- `transactionId`
- `productId`
- `productNameSnapshot`
- `unitPriceSnapshot`
- `quantity`
- `subtotal`

### PaymentProof

- `id`
- `transactionId`
- `storageKey`
- `originalFileName`
- `mimeType`
- `fileSize`
- `uploadedBy`
- `uploadedAt`
- Informasi verifikasi jika fitur tersebut digunakan.

### DepotProfile

Menyimpan informasi depot yang dapat dikelola owner dan ditampilkan secara publik.

### FAQ

Ditambahkan jika fitur FAQ diaktifkan. Minimal memiliki ID, pertanyaan, jawaban, status publikasi, dan timestamp.

### AuditLog

Disarankan untuk mencatat aksi penting, misalnya pembatalan transaksi dan perubahan status verifikasi. Hindari menyimpan rahasia atau informasi sensitif yang tidak diperlukan di log.

Entitas untuk pesanan online, chatbot berbasis dokumen, atau integrasi eksternal hanya ditambahkan ketika fitur terkait disetujui.

## 10. API Awal

Sesuaikan endpoint dengan pola proyek, tetapi dokumentasikan API final.

### Autentikasi

- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`

### Produk/Layanan

- `GET /api/products`
- `POST /api/products`
- `PATCH /api/products/:id`

### Transaksi

- `GET /api/transactions`
- `POST /api/transactions`
- `GET /api/transactions/:id`
- `POST /api/transactions/:id/payment-proof`
- `POST /api/transactions/:id/cancel`

### Pembayaran

- `PATCH /api/transactions/:id/payment-verification`, jika verifikasi diaktifkan.

### Laporan

- `GET /api/reports/summary`
- `GET /api/reports/daily`
- `GET /api/reports/weekly`

### Informasi Depot

- `GET /api/depot-profile`
- `PATCH /api/depot-profile`

### Fitur Opsional

- Endpoint FAQ.
- `POST /api/ai/predict`, jika model AI tersedia.
- `POST /api/ai/chat`, jika chatbot diaktifkan.

Gunakan validasi request, status HTTP yang tepat, format error yang konsisten, dan jangan mengirim stack trace kepada pengguna produksi.

## 11. Environment Variables

Buat file `.env.example` tanpa kredensial asli.

```dotenv
DATABASE_URL=
SESSION_SECRET=

AI_SERVICE_URL=
GEMINI_API_KEY=

STORAGE_ENDPOINT=
STORAGE_BUCKET=
STORAGE_ACCESS_KEY_ID=
STORAGE_SECRET_ACCESS_KEY=

FONNTE_TOKEN=
```

Ketentuan:

- `AI_SERVICE_URL` hanya digunakan jika layanan model diaktifkan.
- `GEMINI_API_KEY` hanya digunakan jika chatbot menggunakan Gemini.
- Variabel storage disesuaikan dengan provider yang dipilih.
- `FONNTE_TOKEN` hanya digunakan jika integrasi WhatsApp telah disetujui.
- Jangan gunakan awalan `VITE_` untuk secret.
- Jangan commit file `.env` yang berisi kredensial.

## 12. Keamanan dan Integritas

- Validasi semua input di backend.
- Terapkan autentikasi dan otorisasi pada seluruh endpoint privat.
- Cegah akses lintas role dan akses data melalui ID yang tidak berhak.
- Validasi file upload di server.
- Batasi ukuran file dan request pada endpoint yang relevan.
- Jangan mencatat password, token, API key, atau isi bukti pembayaran ke log.
- Gunakan constraint database dan transaksi database untuk menjaga konsistensi.
- Jangan mengembalikan detail internal server kepada pengguna.
- Pisahkan data demo dan data produksi.
- Sediakan prosedur backup dan pemulihan yang sesuai dengan lingkungan deployment.
- Pastikan bukti pembayaran tidak bisa diakses publik tanpa otorisasi.

## 13. Kebutuhan Nonfungsional

### Keamanan

Data internal dan bukti pembayaran harus terlindungi.

### Integritas

Total transaksi harus sesuai dengan item yang tercatat dan dihitung di backend.

### Keandalan

Kegagalan layanan AI tidak boleh menghentikan pencatatan transaksi.

### Kemudahan Penggunaan

Petugas dapat menyelesaikan pencatatan transaksi tanpa langkah yang tidak diperlukan.

### Performa

Gunakan pagination, filter, dan agregasi database untuk menghindari pemuatan data berlebihan.

### Responsivitas

Aplikasi dapat digunakan pada desktop dan perangkat mobile.

### Maintainability

Kode modular, konsisten, dan terdokumentasi.

### Aksesibilitas

Form memiliki label, fokus keyboard terlihat, dan kontras teks memadai.

## 14. Kriteria Penerimaan MVP

MVP dianggap selesai jika:

- [ ] Owner awal dapat dibuat melalui prosedur setup yang aman.
- [ ] Pengguna internal dapat login dan logout.
- [ ] Endpoint privat memeriksa autentikasi dan role.
- [ ] Owner dapat mengelola produk/layanan dan harga.
- [ ] Petugas dapat membuat transaksi dengan beberapa item.
- [ ] Total dihitung dengan benar di backend.
- [ ] Harga historis tidak berubah ketika harga produk diperbarui.
- [ ] Bukti pembayaran non-tunai dapat diunggah dan disimpan secara privat.
- [ ] Pengguna tanpa izin tidak dapat membuka bukti pembayaran.
- [ ] Transaksi dapat dicari, difilter, dan dilihat detailnya.
- [ ] Dashboard dan laporan mengambil data nyata dari database.
- [ ] Transaksi yang dibatalkan tidak dihitung sebagai pemasukan.
- [ ] Informasi publik dapat dikelola oleh owner.
- [ ] Semua form utama memiliki validasi.
- [ ] Halaman memiliki loading, error, dan empty state.
- [ ] Migration, lint, test, dan build dapat dijalankan.
- [ ] README menjelaskan instalasi, environment variables, migration, seed, test, dan menjalankan aplikasi.
- [ ] Tidak ada secret yang tersimpan di repository.
- [ ] Tidak ada fitur yang tampak berfungsi tetapi sebenarnya hanya berupa mockup.

## 15. Di Luar Cakupan MVP

Jangan implementasikan hal berikut tanpa persetujuan:

- Membuat LLM dari nol.
- Mengklaim model AI telah dilatih tanpa model, dataset, dan evaluasi nyata.
- Verifikasi otomatis validitas bukti transfer.
- Integrasi langsung ke rekening bank.
- Estimasi pengantaran berbasis ML tanpa data yang memadai.
- Pemesanan online dan alur pengiriman lengkap.
- Integrasi WhatsApp dua arah sebelum API, webhook, biaya, dan alurnya dikonfirmasi.
- Aplikasi native Android/iOS.
- Informasi bisnis fiktif yang ditampilkan sebagai fakta.

## 16. Urutan Implementasi

Kerjakan secara berurutan:

1. Audit repository dan laporkan temuan singkat.
2. Siapkan konfigurasi aplikasi, environment, database, dan migration.
3. Implementasikan autentikasi dan role.
4. Implementasikan pengelolaan produk/layanan.
5. Implementasikan transaksi beserta item dan aturan integritas.
6. Implementasikan upload bukti pembayaran privat.
7. Implementasikan daftar, pencarian, filter, dan detail transaksi.
8. Implementasikan dashboard dan laporan.
9. Implementasikan pengelolaan informasi publik depot.
10. Tambahkan test untuk perhitungan, otorisasi, upload, pembatalan, dan laporan.
11. Tambahkan FAQ atau AI hanya setelah use case dan kebutuhannya jelas.
12. Jalankan lint, test, build, dan pemeriksaan migration.
13. Lengkapi README dan dokumentasi API.

## 17. Catatan Keputusan yang Masih Perlu Dikonfirmasi

Sebelum fitur terkait dibangun, pastikan keputusan berikut dengan pemilik depot atau tim:

- Apakah transaksi dicatat oleh satu petugas atau beberapa petugas?
- Apakah pembayaran non-tunai harus diverifikasi owner?
- Apakah pelanggan perlu memesan melalui website, atau website cukup menampilkan informasi?
- Apakah depot benar-benar membutuhkan integrasi WhatsApp melalui Fonnte?
- Apakah antrean dan estimasi waktu pengantaran diperlukan?
- Use case apa yang akan ditangani model AI, dan apakah data yang tersedia memadai?
- Layanan penyimpanan file dan deployment apa yang akan digunakan?

Jangan menganggap jawaban atas pertanyaan tersebut sudah disetujui sebelum ada konfirmasi.

---

## Prinsip Akhir

Prioritaskan alur transaksi yang benar, data yang aman, laporan yang akurat, dan aplikasi yang benar-benar berfungsi. Jangan menambahkan fitur hanya demi banyaknya fitur. Implementasikan MVP terlebih dahulu, lalu kembangkan fitur tambahan berdasarkan kebutuhan nyata depot dan persyaratan capstone yang telah diverifikasi.