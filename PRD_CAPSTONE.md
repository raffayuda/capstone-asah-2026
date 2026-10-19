# PRD — Sistem Digitalisasi Depot Air Minum Tirta Mandiri
**Asah 2026 — Capstone Project**  
**Versi:** 2.0 (revisi)  
**Status:** Draft kerja — wajib divalidasi terhadap checklist lengkap setiap learning path dan dikonfirmasi kepada pemilik depot.

---

## 1. Ringkasan Proyek

Sistem Digitalisasi Depot Air Minum Tirta Mandiri adalah aplikasi web untuk memusatkan pencatatan transaksi, menyimpan bukti pembayaran non-tunai, membuat rekap pendapatan, dan menampilkan informasi depot. Fitur pemesanan online serta integrasi WhatsApp dapat ditambahkan setelah scope dikonfirmasi pemilik dan fitur inti selesai.

Proyek juga harus memenuhi tugas capstone dari beberapa learning path. Karena itu, pengembangan dibagi menjadi:
- **Main Quest:** pekerjaan wajib tiap learning path.
- **Side Quest:** fitur tambahan tiap learning path.
- **Integrasi:** menghubungkan aplikasi Full-Stack dengan model AI dan fitur Generative AI.
- **Bukti penilaian:** kode, dokumentasi, pengujian, dataset, metrik, serta demo.

> **Catatan validasi sumber:** Checklist Gen AI yang terlihat pada materi yang dikirim mencantumkan preprocessing, pembangunan dan perbandingan minimal dua model/konfigurasi, serving REST API dengan FastAPI/Flask, penggunaan API generatif sebagai fitur tambahan, serta larangan tertentu. Rincian checklist lengkap Main Quest/Side Quest Full-Stack dan Data Science belum tersedia dalam bentuk teks yang dapat diverifikasi di percakapan ini. Bagian Full-Stack di bawah adalah pemetaan implementasi yang diusulkan, bukan klaim bahwa seluruh checklist resmi sudah terverifikasi. Cocokkan dengan Playbook lengkap sebelum submission.

## 2. Latar Belakang dan Masalah

Berdasarkan interview awal:
- Pencatatan transaksi harian masih memerlukan proses manual.
- Bukti pembayaran non-tunai yang dikirim melalui WhatsApp berisiko hilang atau sulit ditemukan.
- Rekap pendapatan harian/mingguan membutuhkan waktu.
- Informasi depot perlu disajikan dengan jelas kepada pelanggan.

**Rumusan masalah:** Petugas/kasir Depot Air Minum Tirta Mandiri mengalami kesulitan mencatat dan menelusuri transaksi serta bukti pembayaran ketika melayani penjualan harian. Hal ini memperlambat rekap dan menyulitkan pemeriksaan transaksi. Depot membutuhkan pencatatan terpusat, bukti pembayaran yang terhubung ke transaksi, dan laporan yang mudah diperiksa.

## 3. Tujuan dan Indikator Keberhasilan

1. Kasir dapat mencatat transaksi dengan konsisten.
2. Bukti pembayaran dapat disimpan dan ditemukan kembali dari detail transaksi.
3. Pemilik dapat melihat rekap harian/mingguan dan menelusuri transaksi sumber.
4. Pelanggan dapat melihat informasi depot yang telah dikonfirmasi pemilik.
5. Model AI utama dapat dilatih, dievaluasi, dibandingkan, dan disajikan melalui REST API.
6. Fitur Generative AI dapat menjawab pertanyaan yang bersumber dari informasi resmi depot.
7. Seluruh kontribusi Full-Stack, Data Science, dan Gen AI terdokumentasi dan dapat didemokan.

Indikator aplikasi: kecocokan total laporan terhadap perhitungan manual pada data uji, transaksi dan bukti dapat ditelusuri, pembatasan akses sesuai role, serta alur utama berhasil diuji. Indikator model: metrik evaluasi dan perbandingan dilaporkan secara transparan. Jangan menjanjikan persentase peningkatan bisnis sebelum ada pengukuran lapangan.

## 4. Target Pengguna dan Role Aplikasi

### 4.1 Kasir/Petugas Depot — pengguna utama internal
- Login ke dashboard.
- Membuat transaksi, memilih produk/layanan, memasukkan kuantitas dan metode pembayaran.
- Mengunggah bukti pembayaran non-tunai.
- Melihat dan mencari transaksi yang menjadi kewenangannya.
- Memperbarui status sesuai izin yang diberikan.

### 4.2 Pemilik Depot — pengelola
- Melihat ringkasan transaksi dan pendapatan.
- Meninjau transaksi serta bukti pembayaran.
- Melihat rekap harian/mingguan dan filter tanggal.
- Mengelola harga, produk/layanan, jam operasional, kontak, dan FAQ.
- Mengelola akun kasir jika fitur ini disepakati.

### 4.3 Pelanggan — pengguna eksternal
- Melihat profil depot, layanan, harga, jam operasional, dan kontak.
- Bertanya melalui chatbot informasi.
- Membuat pesanan dari website jika pemesanan online disetujui sebagai scope.

### 4.4 Prinsip hak akses
- Pelanggan tidak dapat melihat transaksi pelanggan lain.
- Kasir tidak dapat mengubah pengaturan sensitif pemilik atau menghapus transaksi permanen.
- Bukti pembayaran hanya dapat dibuka oleh role yang berwenang.
- Perubahan status transaksi yang penting harus dapat ditelusuri.
- Verifikasi uang diterima tetap dilakukan manusia; unggahan gambar bukan bukti otomatis bahwa dana sudah masuk.

## 5. Ruang Lingkup Produk

### 5.1 MVP prioritas tinggi

**A. Informasi depot**
- Profil, kontak, jam operasional, layanan/produk, harga, dan FAQ resmi.

**B. Pencatatan transaksi**
- Nomor transaksi unik, waktu, kasir, item, kuantitas, harga saat transaksi, subtotal, total, metode pembayaran, dan status verifikasi bila diperlukan.
- Metode pembayaran minimal tunai dan non-tunai.
- Pencarian dan filter riwayat transaksi.

**C. Bukti pembayaran**
- Unggah gambar bukti non-tunai.
- Hubungkan file ke transaksi.
- Tampilkan file dari detail transaksi kepada pengguna berwenang.
- Validasi tipe dan ukuran file; gunakan penyimpanan privat.

**D. Dashboard dan laporan**
- Ringkasan jumlah transaksi dan pendapatan.
- Rekap harian dan mingguan.
- Filter rentang tanggal.
- Pemisahan tunai dan non-tunai.
- Daftar transaksi yang perlu diverifikasi.

### 5.2 Scope bersyarat: pemesanan dan WhatsApp
Interview awal memprioritaskan transaksi dan bukti pembayaran; pemesanan online, pengantaran, serta integrasi WhatsApp perlu dikonfirmasi ulang. Jika disetujui:
- Pelanggan mengisi nama/kontak, jumlah galon, pilihan antar/ambil, dan alamat jika perlu.
- Pesanan website tersimpan ke database sebelum notifikasi WhatsApp dikirim.
- Pesanan tampil di dashboard dengan status: baru, dikonfirmasi, diproses, selesai, atau dibatalkan.
- Pesan WhatsApp masuk hanya otomatis menjadi draft pesanan jika webhook/API paket Fonnte yang digunakan memang mendukungnya. Pesan ambigu perlu konfirmasi manual.
- Integrasi WhatsApp dikerjakan setelah transaksi, bukti pembayaran, laporan, dan kewajiban capstone inti aman.

Jangan mengklaim ETA pengantaran akurat tanpa metode estimasi dan data pendukung yang layak.

## 6. Rancangan Main Quest dan Side Quest per Learning Path

> Bagian ini memetakan pekerjaan yang direncanakan. Untuk status “wajib resmi”, tim harus mencocokkan setiap baris dengan checklist lengkap Playbook learning path masing-masing.

### 6.1 Full-Stack

**Implementasi aplikasi utama**
- React untuk UI, Express.js untuk backend aplikasi, PostgreSQL untuk database.
- Autentikasi dan otorisasi role kasir/pemilik.
- CRUD data layanan/harga, transaksi, bukti pembayaran, dan informasi depot.
- Dashboard dan laporan dari data database.
- Validasi input di frontend dan backend.
- Penanganan error/loading/empty state.
- Integrasi REST API dengan layanan model FastAPI.
- Integrasi fitur chatbot generatif pada UI.
- Pengujian alur end-to-end dan dokumentasi setup/deployment.

**Pemetaan Side Quest Full-Stack**
- Side Quest Full-Stack perlu diisi sesuai nama dan persyaratan resmi dari Playbook. Dalam rancangan aplikasi, kandidat kontribusi yang relevan adalah halaman chatbot pelanggan, UI status pesanan (jika disetujui), serta integrasi API AI pada aplikasi React/Express.
- Jangan menyatakan kandidat tersebut memenuhi Side Quest sebelum mencocokkan requirement resmi dan kriteria demo/submission.
- Bukti yang disiapkan: kode frontend/backend, kontrak endpoint, tangkapan layar atau video demo, pengujian, README, dan kontribusi masing-masing anggota.

### 6.2 Data Science — model utama

- Menentukan masalah model yang benar-benar relevan dengan proses depot.
- Mengumpulkan/menyusun dataset sesuai skema label.
- Melakukan preprocessing sebelum training.
- Membagi data train/validation/test dengan benar.
- Melatih dan membandingkan minimal dua model/konfigurasi pada metrik yang sama, sesuai checklist Gen AI yang diberikan.
- Menganalisis kesalahan, memilih model berdasar hasil, dan menyimpan artefak model.
- Mendokumentasikan sumber data, metode, hasil, keterbatasan, dan cara reproduksi.

**Kandidat model untuk dipertimbangkan:** klasifikasi intent pesan pelanggan, misalnya `tanya_harga`, `pemesanan`, `keluhan`, `informasi_layanan`, dan `lainnya`. Ini masih kandidat, bukan keputusan final; pastikan sesuai seluruh checklist Data Science dan Gen AI.

**Eksperimen baseline yang bisa diuji:** TF-IDF + Multinomial Naive Bayes dibandingkan dengan TF-IDF + Logistic Regression. Gunakan metrik yang sama seperti macro F1-score, precision, recall, dan confusion matrix. Pemilihan akhir ditentukan hasil eksperimen, bukan asumsi.

### 6.3 Gen AI — Main Quest

Berdasarkan checklist Gen AI yang dikirim:
- Menjelaskan masalah model di README, pengguna sasaran, dan proses sebelum solusi.
- Membangun model AI sesuai kondisi data.
- Melakukan preprocessing.
- Mencantumkan sumber semua dataset, API, library, dan data yang dipakai.
- Membandingkan minimal dua model/konfigurasi menggunakan metrik sama dan mencantumkan tabel perbandingan serta alasan pemilihan di README.
- Menyajikan model melalui REST API menggunakan FastAPI atau Flask agar dapat diakses backend aplikasi.
- Tidak menjadikan ChatGPT/Gemini API sebagai pengganti model utama.
- Tidak menggunakan model TensorFlow Hub dan sumber sejenis sebagai model utama.
- Tidak menggunakan AutoML untuk membangun model utama.
- Tidak menjadikan fork/modifikasi repository proyek AI orang lain sebagai dasar proyek.

Model intent classifier di atas dapat menjadi kandidat hanya setelah diverifikasi terhadap seluruh persyaratan Main Quest. Gemini API ditempatkan sebagai fitur generatif tambahan, bukan model utama.

### 6.4 Gen AI — Side Quest Generative AI/RAG

**Fitur yang direncanakan:** chatbot informasi Depot Air Minum Tirta Mandiri.

Alur:
1. Pemilik/tim menyiapkan informasi terverifikasi: harga, layanan, jam operasional, kontak, dan FAQ.
2. Dokumen dipecah menjadi potongan teks jika diperlukan.
3. Embedding dibuat menggunakan model embedding yang dipilih.
4. Embedding dan metadata disimpan di vector store/database yang sesuai.
5. Pertanyaan pelanggan diubah menjadi embedding.
6. Sistem mengambil potongan informasi yang relevan.
7. Potongan yang ditemukan diberikan sebagai konteks ke Gemini API.
8. Chatbot menjawab dengan konteks tersebut; jika sumber tidak ditemukan, chatbot menyatakan tidak tahu dan mengarahkan ke petugas.

Model embedding/LLM siap pakai boleh menjadi komponen pendukung Side Quest sesuai checklist yang dikirim. Cantumkan sumber dan konfigurasi. Uji jawaban dengan pertanyaan acuan; jangan mengarang harga, status pembayaran, stok, atau status pesanan.

**Batasan:** pastikan RAG benar-benar diperlukan oleh checklist Side Quest. Jika checklist meminta bentuk implementasi tertentu, sesuaikan arsitektur dengan istilah dan kriteria resmi tersebut.

## 7. Dataset dan Strategi Model Saat Data UMKM Terbatas

Depot belum menyediakan dataset historis yang cukup. Dataset besar dari Kaggle tidak otomatis wajib dan model tidak harus dibuat dari nol sebagai neural network. Namun, model utama tetap harus benar-benar dilatih/dibangun oleh tim sesuai ketentuan capstone.

### 7.1 Sumber data yang mungkin
1. **Dataset sintetis berlabel:** dibuat dari skenario nyata yang divalidasi pemilik, untuk memulai eksperimen.
2. **Contoh pesan nyata yang dianonimkan:** hanya jika pemilik mengizinkan; hapus nama, nomor telepon, alamat, dan informasi pribadi.
3. **Dataset publik:** hanya jika relevan, lisensi mengizinkan, dan sumber dicantumkan.
4. **FAQ/profil depot:** sumber pengetahuan chatbot; bukan otomatis dataset training untuk klasifikasi intent.
5. **Data transaksi dummy:** untuk pengujian dashboard dan laporan; tidak otomatis cocok untuk training intent classifier.

### 7.2 Cara menyiapkan data sintetis
- Tetapkan definisi tiap label sebelum menulis contoh.
- Buat variasi bahasa, ejaan, panjang, dan cara pelanggan bertanya.
- Minta anggota tim lain memeriksa label; validasi skenario dengan pemilik.
- Hilangkan duplikasi dan contoh yang membocorkan jawaban.
- Pisahkan train/validation/test setelah mengelompokkan contoh yang berasal dari template atau skenario serupa untuk mengurangi data leakage.
- Jelaskan dengan jujur bahwa data sintetis membatasi generalisasi ke percakapan nyata.

Jumlah data ditetapkan setelah skema dan kualitas data ditinjau. Beberapa ratus contoh dapat menjadi titik awal eksperimen, tetapi bukan persyaratan resmi atau jaminan akurasi.

## 8. Arsitektur dan Stack

### Aplikasi web
- **Frontend:** React + Vite (JavaScript).
- **Komponen UI:** shadcn/ui.
- **Styling:** Tailwind CSS.
- **Backend:** Node.js + Express.js (JavaScript).
- **Database:** PostgreSQL.
- **ORM:** Prisma.
- **Validasi:** gunakan skema validasi yang konsisten pada endpoint.
- **Penyimpanan bukti:** object/file storage privat yang sesuai anggaran.
- **Deployment web:** Vercel jika cocok dengan kebutuhan runtime dan batas paket.

### Layanan AI
- **Python + FastAPI** untuk serving model utama.
- Express.js memanggil FastAPI melalui HTTPS.
- **Gemini API** dipakai hanya untuk fitur generatif Side Quest.
- Vector store untuk RAG dipilih berdasarkan batasan deployment, biaya, dan dukungan teknis.

### Kenapa Python tetap dipakai?
Aplikasi utama tetap JavaScript. Python hanya menjadi layanan model terpisah agar dapat memakai library machine learning yang sesuai. Model FastAPI tidak perlu dijalankan di Vercel; deploy pada layanan yang mendukung Python. Express.js menghubungkan aplikasi dengan model melalui REST API.

### Diagram alur

```text
Pengguna
   |
React + shadcn/ui
   |
Express.js API -----------------------> PostgreSQL
   |                                       |
   |                                       +--> Transaksi, bukti, laporan
   |
   +--> FastAPI (model utama yang dilatih tim)
   |
   +--> Gemini API + retrieval/vector store (chatbot Side Quest)
   |
   +--> Fonnte (opsional, jika integrasi disetujui dan didukung)
```

Transaksi harus tersimpan sebelum notifikasi eksternal dijalankan. Gangguan FastAPI, Gemini, atau WhatsApp tidak boleh menghapus transaksi yang sudah berhasil disimpan.

## 9. Kebutuhan Fungsional

| ID | Fitur | Prioritas |
|---|---|---|
| FR-01 | Login dan akses berdasarkan role | Tinggi |
| FR-02 | CRUD produk/layanan dan harga | Tinggi |
| FR-03 | Kasir membuat dan mencari transaksi | Tinggi |
| FR-04 | Total transaksi dihitung di backend | Tinggi |
| FR-05 | Unggah dan lihat bukti pembayaran secara privat | Tinggi |
| FR-06 | Status verifikasi pembayaran | Tinggi |
| FR-07 | Rekap harian/mingguan dan filter tanggal | Tinggi |
| FR-08 | Profil dan FAQ depot | Tinggi |
| FR-09 | Model utama tersedia melalui REST API | Wajib capstone sesuai checklist yang diberikan |
| FR-10 | Preprocessing dan evaluasi model terdokumentasi | Wajib capstone sesuai checklist yang diberikan |
| FR-11 | Perbandingan minimal dua model/konfigurasi | Wajib capstone sesuai checklist yang diberikan |
| FR-12 | Chatbot generatif dengan sumber informasi depot | Side Quest yang direncanakan |
| FR-13 | RAG dengan retrieval dari knowledge base | Jika sesuai checklist Side Quest |
| FR-14 | Pemesanan online | Bersyarat, perlu persetujuan pemilik |
| FR-15 | Notifikasi/penerimaan pesanan via WhatsApp | Opsional dan bergantung dukungan provider |
| FR-16 | Ekspor laporan CSV | Opsional |

## 10. Entitas Data Utama

- `User`: akun, role, status.
- `Product`: nama, harga, deskripsi, status aktif.
- `Transaction`: nomor transaksi, petugas, waktu, total, metode pembayaran, status.
- `TransactionItem`: produk, kuantitas, harga saat transaksi, subtotal.
- `PaymentProof`: lokasi file privat, transaksi terkait, waktu unggah, status pemeriksaan.
- `DepotInformation`: profil, kontak, jam operasional, FAQ.
- `Order`: hanya jika pemesanan online disetujui.
- `KnowledgeDocument`/`KnowledgeChunk`: sumber dan potongan teks untuk RAG, bila digunakan.
- `AIRequestLog` (opsional): tipe permintaan, waktu, hasil ringkas, status; minimalkan penyimpanan pesan pribadi.
- `AuditLog` (opsional): catatan perubahan penting.

## 11. Kriteria Penerimaan dan Bukti Demo

### Full-Stack — bukti implementasi
- Role dan pembatasan akses dapat didemokan.
- Kasir membuat transaksi, mengunggah bukti, lalu transaksi muncul di daftar.
- Pemilik melihat rekap yang cocok dengan data transaksi uji.
- UI memiliki state loading, error, dan data kosong.
- Validasi backend dan penanganan error bekerja.
- Integrasi API model dan chatbot dapat didemokan.
- README menjelaskan instalasi, konfigurasi environment, migrasi database, menjalankan frontend/backend, dan deployment.
- Side Quest Full-Stack resmi tetap harus dipetakan ke checklist aslinya; bukti di atas adalah bukti proyek yang diusulkan, bukan pengganti kriteria resmi.

### Data Science/Gen AI — bukti model
- Dataset dan sumber data dicatat.
- Preprocessing dilakukan dan dijelaskan.
- Dua model/konfigurasi diuji dengan metrik yang sama.
- Tabel hasil dan alasan pemilihan ada di README.
- REST API model berjalan dan mengembalikan respons terstruktur.
- Keterbatasan data sintetis dan risiko salah klasifikasi dijelaskan.

### Side Quest Generative AI
- Chatbot menjawab pertanyaan yang ada dalam sumber pengetahuan.
- Pertanyaan tanpa sumber ditangani dengan fallback.
- Hasil uji jawaban dicatat.
- API, embedding model, vector store, dan sumber pengetahuan didokumentasikan.

## 12. Pengujian

- Unit/integration test untuk total transaksi, validasi, otorisasi, dan laporan.
- Uji bahwa pelanggan tidak dapat membaca transaksi orang lain.
- Uji upload file tidak valid dan pembatasan akses file.
- Cocokkan laporan dengan hitungan manual dari data uji.
- Uji FastAPI dengan input valid, kosong, dan format salah.
- Uji integrasi Express–FastAPI termasuk timeout dan layanan tidak tersedia.
- Uji klasifikasi dengan test set yang tidak dipakai training.
- Laporkan precision, recall, macro F1-score, dan confusion matrix jika cocok dengan tugas klasifikasi.
- Uji chatbot dengan daftar pertanyaan dan jawaban acuan dari pemilik.
- Uji bahwa kegagalan AI/WhatsApp tidak mengganggu pencatatan transaksi.

## 13. Rencana Kerja Awal Empat Minggu

### Minggu 1
- Validasi scope dan alur kerja dengan pemilik.
- Ambil checklist lengkap dari semua learning path dan buat matriks requirement → implementasi → bukti.
- Finalisasi model kandidat dan skema dataset.
- Rancang database, API, role, dan desain UI.

### Minggu 2
- Implementasikan transaksi, bukti pembayaran, laporan, dan informasi depot.
- Siapkan dataset serta preprocessing.
- Latih baseline model pertama dan kedua.
- Siapkan FAQ/knowledge base untuk chatbot.

### Minggu 3
- Evaluasi dan bandingkan model.
- Deploy FastAPI dan integrasikan dengan Express.
- Bangun chatbot/RAG sesuai checklist Side Quest.
- Lengkapi UI React + shadcn/ui.
- Pemesanan online hanya jika scope disetujui.

### Minggu 4
- Uji end-to-end, hak akses, model, dan chatbot.
- Finalisasi README, sumber data, metrik, dan hasil perbandingan.
- Rekam demo dan rapikan repository.
- Integrasi WhatsApp hanya jika kewajiban utama selesai dan provider mendukung kebutuhan.

Jadwal ini adalah rencana awal, bukan ketentuan resmi Playbook.

## 14. Risiko dan Mitigasi

| Risiko | Mitigasi |
|---|---|
| Tidak ada data nyata depot | Mulai dari data sintetis yang transparan; cari validasi pemilik dan data anonim berizin |
| Data sintetis terlalu mudah/seragam | Variasikan skenario, audit label, cegah data leakage, jangan klaim generalisasi |
| Model tidak cocok dengan checklist | Verifikasi seluruh checklist sebelum menetapkan model final |
| Scope aplikasi terlalu luas | Prioritaskan transaksi, bukti, laporan, Main Quest, dan serving model |
| FastAPI tidak bisa deploy di Vercel | Deploy layanan model terpisah |
| API generatif mencapai limit | Chatbot gagal secara terisolasi; transaksi tetap berjalan |
| Chatbot mengarang informasi | Retrieval sumber resmi, prompt pembatas, fallback ke petugas, dan pengujian |
| Bukti pembayaran tidak benar | Status verifikasi manual |
| Fonnte tidak mendukung webhook yang diperlukan | Validasi paket lebih awal; jadikan fitur bersyarat |

## 15. Hal yang Wajib Divalidasi Sebelum Menganggap PRD Final

1. Checklist lengkap Main Quest dan Side Quest Full-Stack.
2. Checklist lengkap Main Quest dan Side Quest Data Science.
3. Checklist lengkap Main Quest dan Side Quest Gen AI.
4. Apakah kandidat intent classifier memenuhi kebutuhan model resmi.
5. Apakah RAG, embedding, dan vector store adalah syarat eksplisit Side Quest Gen AI atau hanya rancangan solusi.
6. Persetujuan pemilik untuk pemesanan online, pengantaran, dan integrasi WhatsApp.
7. Informasi harga, layanan, jam operasional, dan FAQ resmi.
8. Izin untuk menggunakan pesan/transaksi nyata yang dianonimkan.
9. Anggaran, kuota, dan platform deployment database, file storage, FastAPI, vector store, dan Gemini API.

## 16. Di Luar Scope MVP

- Melatih LLM dari nol.
- Prediksi permintaan atau estimasi pengantaran berbasis ML tanpa data historis memadai.
- Verifikasi pembayaran otomatis hanya berdasarkan gambar.
- Integrasi bank langsung.
- Jaminan integrasi WhatsApp dua arah untuk produksi.
- Aplikasi native Android/iOS.
- Analitik bisnis lanjutan yang membutuhkan data historis panjang.

---

## Ringkasan

Produk inti adalah pencatatan transaksi, penyimpanan bukti pembayaran, laporan, dan informasi depot. Aplikasi dibuat dengan React + shadcn/ui + Tailwind CSS, Express.js, PostgreSQL, dan Prisma. Model utama dilatih serta dievaluasi oleh tim dan disajikan lewat FastAPI. Gemini API dipakai sebagai fitur generatif tambahan, dengan RAG bila sesuai checklist Side Quest. Pemesanan dan WhatsApp tetap bersyarat sampai scope disepakati pemilik.

**Penting:** PRD ini adalah revisi perencanaan yang lebih lengkap, tetapi belum dapat disebut checklist-compliant secara final sebelum seluruh butir Playbook Full-Stack, Data Science, dan Gen AI dicocokkan satu per satu.
