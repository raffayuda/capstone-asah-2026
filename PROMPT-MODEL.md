# Prompt Implementasi Model Klasifikasi Pesan dengan FastAPI

## 1. Peran dan Tujuan

Bertindaklah sebagai Machine Learning Engineer dan Backend Python Engineer yang berpengalaman.

Saya sedang mengembangkan sistem digitalisasi untuk UMKM depot air minum. Saya membutuhkan layanan klasifikasi teks yang berfungsi sebagai tahap awal pemrosesan pesan pelanggan sebelum pesan diteruskan ke Gemini API.

Bangun model machine learning yang **dilatih sendiri menggunakan dataset**, bukan sekadar memanggil model AI eksternal untuk menentukan kategori pesan.

Layanan ini hanya bertanggung jawab untuk:
1. Menerima pesan teks pelanggan.
2. Mengklasifikasikan maksud pesan.
3. Menghasilkan kategori, confidence score, dan keputusan apakah pesan cukup jelas untuk diproses.
4. Memberikan hasil klasifikasi melalui REST API menggunakan FastAPI.

Gemini API akan diintegrasikan secara terpisah oleh aplikasi utama setelah layanan klasifikasi ini selesai.

## 2. Teknologi yang Digunakan

Gunakan teknologi berikut:

- Python 3.11 atau versi kompatibel.
- FastAPI sebagai REST API.
- Uvicorn sebagai ASGI server.
- scikit-learn untuk machine learning.
- TF-IDF untuk ekstraksi fitur teks.
- Logistic Regression sebagai algoritma klasifikasi utama.
- Pandas untuk pengolahan dataset.
- Joblib untuk menyimpan dan memuat model.
- Pytest untuk pengujian.
- Pydantic untuk validasi request dan response.

Jangan menggunakan Gemini API, OpenAI API, atau layanan AI eksternal di dalam layanan klasifikasi ini.

## 3. Kategori Klasifikasi

Buat klasifikasi awal dengan kategori berikut:

| Label | Deskripsi | Contoh pesan |
|---|---|---|
| `harga_produk` | Menanyakan harga produk atau layanan | "Berapa harga galon isi ulang?" |
| `pemesanan` | Bermaksud memesan atau menanyakan cara pemesanan | "Saya mau pesan dua galon." |
| `jam_operasional` | Menanyakan jam buka, jam tutup, atau jadwal layanan | "Depot buka sampai jam berapa?" |
| `keluhan` | Menyampaikan keluhan terhadap produk atau layanan | "Pesanan saya belum sampai." |
| `informasi_umum` | Menanyakan alamat, layanan, atau informasi depot lainnya | "Alamat depotnya di mana?" |
| `lainnya` | Pesan yang tidak termasuk kategori di atas | "Apakah bisa bantu hal lain?" |

Buat definisi kategori yang jelas agar label tidak tumpang tindih. Jika satu pesan memiliki beberapa maksud, tentukan kebijakan pelabelan yang konsisten. Untuk versi awal, gunakan satu label utama per pesan.

Kategori harus mudah ditambah atau diubah pada masa mendatang.

## 4. Dataset dan Pelatihan Model

Buat pipeline training terpisah dari aplikasi FastAPI.

Persyaratan:

1. Siapkan dataset berlabel dalam format CSV dengan kolom `text` dan `label`.
2. Buat dataset awal yang cukup representatif untuk eksperimen, misalnya 100–200 contoh per kategori. Jumlah tersebut merupakan target awal, bukan jaminan kualitas.
3. Dataset awal boleh menggunakan contoh sintetis jika data percakapan pelanggan nyata belum tersedia. Beri dokumentasi bahwa data tersebut sintetis dan jangan mengklaimnya sebagai data pelanggan nyata.
4. Variasikan bahasa Indonesia sehari-hari, singkatan, typo yang wajar, dan cara bertanya yang berbeda.
5. Hindari contoh duplikat atau variasi yang terlalu mirip sehingga hasil evaluasi terlihat bagus secara tidak realistis.
6. Pisahkan data training dan testing secara stratified, misalnya 80:20, dengan random seed yang tetap.
7. Gunakan pipeline scikit-learn yang menggabungkan `TfidfVectorizer` dan `LogisticRegression`.
8. Simpan model terlatih menggunakan Joblib.
9. Simpan juga metadata model, label yang digunakan, versi model, dan metrik evaluasi.
10. Sediakan skrip training yang dapat dijalankan kembali saat dataset diperbarui.

Jangan melatih ulang model setiap kali API menerima request.

Jika dataset belum cukup representatif, dokumentasikan keterbatasannya dan sarankan pengumpulan data tambahan.

## 5. Evaluasi Model

Setelah training, hitung dan tampilkan:

- Accuracy.
- Precision, recall, dan F1-score per kategori.
- Macro F1-score.
- Confusion matrix.
- Jumlah data per kategori.
- Hasil evaluasi pada data testing yang tidak digunakan selama training.

Simpan hasil evaluasi ke file yang mudah diperiksa, misalnya `reports/metrics.json` dan `reports/classification_report.txt`.

Jangan mengklaim model siap produksi hanya berdasarkan accuracy. Periksa terutama kategori yang sering tertukar dan kemampuan model mengenali pesan di luar distribusi dataset.

Jika memungkinkan, buat dataset evaluasi tambahan yang berisi variasi pesan baru yang tidak terlalu mirip dengan data training.

## 6. Confidence Score dan Penanganan Ketidakpastian

API harus mengembalikan confidence score berdasarkan probabilitas kelas dari model.

Gunakan ambang awal yang dapat dikonfigurasi, misalnya `0.60`, untuk menandai prediksi yang kurang meyakinkan. Nilai ini adalah titik awal eksperimen, bukan ambang yang pasti optimal.

Perilaku yang diharapkan:

- Jika confidence memenuhi ambang, hasil dapat diteruskan ke tahap berikutnya.
- Jika confidence di bawah ambang, tandai sebagai `needs_clarification` atau arahkan ke fallback.
- Jika model mendeteksi pesan yang tidak dikenal atau tidak relevan, jangan memaksakan kategori yang spesifik.
- Jelaskan bahwa confidence model belum tentu sama dengan probabilitas kebenaran yang terkalibrasi.

Jangan menganggap kategori `lainnya` otomatis dapat dikenali hanya dengan menambah contoh kelas tersebut. Uji perilakunya menggunakan pesan yang tidak tercakup oleh dataset.

## 7. Endpoint FastAPI

Buat endpoint berikut.

### `GET /health`

Mengembalikan status layanan dan informasi apakah model berhasil dimuat.

Contoh response:

{
  "status": "ok",
  "model_loaded": true
}

### `GET /model-info`

Mengembalikan informasi versi model, daftar kategori, dan metadata evaluasi yang aman untuk ditampilkan.

### `POST /classify`

Request:

{
  "text": "Berapa harga galon isi ulang?"
}

Response sukses:

{
  "text": "Berapa harga galon isi ulang?",
  "label": "harga_produk",
  "confidence": 0.87,
  "needs_clarification": false,
  "next_action": "continue_to_gemini"
}

Angka confidence di atas hanya ilustrasi format response, bukan hasil model yang benar-benar telah dilatih.

Jika pesan kurang meyakinkan:

{
  "text": "Itu bagaimana ya?",
  "label": "lainnya",
  "confidence": 0.42,
  "needs_clarification": true,
  "next_action": "ask_clarification"
}

Angka dan kategori pada contoh kedua juga ilustrasi, bukan hasil prediksi aktual.

Validasi input agar:
- Teks tidak boleh kosong.
- Teks hanya berisi spasi ditolak.
- Panjang maksimum pesan dibatasi dan dapat dikonfigurasi.
- Request tidak valid menghasilkan HTTP status code yang sesuai.

## 8. Integrasi dengan Gemini pada Tahap Berikutnya

Jangan membuat integrasi Gemini dalam repository layanan klasifikasi ini. Buat kontrak API yang konsisten agar aplikasi utama dapat mengintegrasikannya nanti.

Alur integrasi yang direncanakan:

1. Aplikasi utama menerima pesan pelanggan.
2. Aplikasi utama mengirim teks ke endpoint `/classify`.
3. Model mengembalikan label, confidence, dan `next_action`.
4. Jika hasilnya meyakinkan, aplikasi utama menggunakan label untuk menentukan konteks dan data yang relevan.
5. Aplikasi utama mengambil informasi aktual dari database, misalnya harga atau jam operasional.
6. Pesan dan informasi yang relevan diteruskan ke Gemini API untuk menyusun jawaban.
7. Jika hasil klasifikasi tidak meyakinkan, aplikasi utama meminta klarifikasi atau menggunakan fallback.

Penting:
- Jangan biarkan label klasifikasi menentukan harga atau fakta bisnis secara langsung.
- Harga, alamat, jam operasional, dan ketersediaan layanan harus berasal dari sumber data yang tepercaya.
- Model klasifikasi tidak boleh dianggap sebagai sistem keamanan atau otorisasi.
- Jangan meneruskan informasi sensitif yang tidak diperlukan ke Gemini.

## 9. Struktur Folder

Gunakan struktur yang rapi dan mudah dikembangkan, misalnya:

```text
message-classifier/
├── notebooks/
│   └── 01_explorasi_dan_training.ipynb
├── data/
│   ├── raw/
│   │   └── dataset.csv
│   └── processed/
├── src/
│   ├── train.py
│   ├── evaluate.py
│   └── preprocessing.py
├── app/
│   ├── main.py
│   ├── schemas.py
│   └── model_service.py
├── models/
│   └── classifier.joblib
├── reports/
│   ├── classification_report.txt
│   └── confusion_matrix.png
├── tests/
├── requirements.txt
└── README.md
```

Sesuaikan struktur jika ada alasan teknis yang kuat. Jangan membuat abstraksi atau terlalu banyak file yang tidak diperlukan.

File model hasil training tidak boleh diwajibkan tersedia sebelum proses training pertama. Berikan instruksi yang jelas untuk membuatnya.

## 10. Kualitas Kode dan Keamanan

- Pisahkan kode training dan kode serving.
- Muat model sekali ketika aplikasi dimulai, bukan pada setiap request.
- Tangani kondisi model belum tersedia dengan error yang jelas.
- Gunakan environment variable untuk konfigurasi yang sesuai.
- Jangan menaruh API key atau secret dalam kode.
- Tambahkan logging seperlunya tanpa mencatat informasi pribadi pelanggan secara tidak perlu.
- Tambahkan validasi dan penanganan error.
- Pastikan file model Joblib berasal dari sumber tepercaya karena memuat file Joblib yang tidak tepercaya dapat menjalankan kode berbahaya.
- Jangan memasukkan dataset berisi data pribadi ke repository publik.
- Pastikan seluruh endpoint memiliki dokumentasi Swagger dari FastAPI.

## 11. Pengujian

Buat automated tests untuk:

- Health check.
- Model berhasil dimuat.
- Klasifikasi pesan dari setiap kategori.
- Input kosong dan input yang hanya berisi spasi.
- Pesan yang melebihi batas panjang.
- Respons saat confidence berada di bawah ambang.
- Kondisi model belum tersedia.
- Bentuk response API yang konsisten.

Pisahkan pengujian kontrak API dari evaluasi kualitas model. Tes endpoint yang berhasil bukan berarti model sudah akurat.

## 12. Deployment

Siapkan aplikasi agar dapat di-deploy sebagai layanan Python mandiri, misalnya pada Render atau platform lain yang mendukung FastAPI.

Sertakan:
- Perintah instalasi dependency.
- Perintah training model.
- Perintah menjalankan API secara lokal.
- Perintah menjalankan tests.
- Konfigurasi port melalui environment variable jika diperlukan.
- Instruksi deployment yang jelas.
- Penjelasan bahwa layanan gratis tertentu dapat mengalami cold start.

Jangan mengasumsikan model tersedia di server jika proses training atau penyediaan artefak model belum dilakukan.

## 13. Dokumentasi README

README harus menjelaskan:

1. Tujuan model dan batasannya.
2. Teknologi yang digunakan.
3. Arti setiap label.
4. Struktur project.
5. Cara instalasi.
6. Cara menyiapkan dan melatih dataset.
7. Cara mengevaluasi model.
8. Cara menjalankan FastAPI.
9. Contoh request dan response.
10. Cara menjalankan automated tests.
11. Cara deployment.
12. Cara menghubungkan endpoint dengan aplikasi utama dan Gemini di tahap berikutnya.
13. Keterbatasan dataset sintetis dan risiko prediksi yang salah.

## 14. Urutan Pengerjaan

Kerjakan secara bertahap:

1. Periksa lingkungan kerja dan repository yang tersedia sebelum mengubah file.
2. Buat struktur project dan dependency.
3. Siapkan dataset awal serta dokumentasikan asal datanya.
4. Buat pipeline training dan evaluasi.
5. Latih model dan simpan artefaknya.
6. Buat layanan FastAPI.
7. Buat tests dan jalankan seluruh tests.
8. Buat README dan instruksi deployment.
9. Verifikasi alur end-to-end menggunakan request nyata ke server lokal.
10. Berikan ringkasan file yang dibuat, cara menjalankan project, metrik evaluasi aktual, keterbatasan yang ditemukan, dan hal yang masih perlu dikerjakan.

Jangan mengarang hasil training, hasil testing, atau metrik evaluasi. Jalankan prosesnya dan laporkan angka yang benar-benar dihasilkan. Jika ada dependency, deployment, atau pengujian yang tidak bisa diselesaikan di lingkungan kerja, jelaskan secara transparan.

**Target akhir:** layanan klasifikasi teks yang benar-benar dilatih, dievaluasi, diuji, dan dapat dijalankan melalui FastAPI secara mandiri, dengan kontrak response yang siap digunakan oleh aplikasi utama sebelum mengirim pesan ke Gemini API.