# Laporan Hasil Pengujian dan Verifikasi Sistem

Dokumen ini menyajikan bukti hasil pengujian yang mudah dibaca oleh penguji maupun reviewer — mencakup **ringkasan hasil uji per modul**, **tangkapan layar aplikasi live**, **hasil uji API produksi**, dan **log eksekusi terminal asli** — beserta tautan referensi ke skrip uji otomatisnya.

---

## Ringkasan Eksekusi Terakhir

Pengujian penuh dijalankan ulang secara berurutan pada **8 Desember 2026** setelah implementasi sistem RAG (OpenRouter Embedding + FAISS), pencatatan riwayat layanan AI di database, dan integrasi Dasbor ML ke aplikasi web:

| Lapisan Pengujian | Perintah Eksekusi | Hasil | Cakupan |
|---|---|---|---|
| **Backend REST API & AI** | `cd backend && npm test` | **73 / 73 Lulus (0 gagal, 0 skip)** — 19 suite (`120,1 dtk`) | Autentikasi, Transaksi POS, Laporan & `.xlsx`, QRIS Statis, SumoPod Sandbox, Bot WA & Telegram, LangGraph Agent, **RAG Dokumen (PDF/TXT + Chunking + Embedding + FAISS + DB Fallback)**, **AI History DB (`AiInteractionLog`)**, Vision AI, ML Proxy (`/api/ml/overview`) |
| **Layanan ML & NLP Python** | `cd services/message-classifier && pytest -v` | **25 / 25 Lulus (0 gagal, 0 skip)** (`6,44 dtk`) | Root `/`, kontrak FastAPI (`/health`, `/model-info`, `/classify`), 3 model Depot ML (`/depot-model-info`, `/predict-delivery-eta`, `/predict-water-quality`, `Water Vision Logistic Regression via cross_dataset_mean_macro_f1`), **FAISS Vector DB (`/rag/status`, `/rag/sync`, `/rag/search`)** |
| **Build Produksi Frontend** | `cd frontend && npm run build` | **Sukses (`0,78 dtk`)** — `2.210` modul | Kompilasi Vite + React 19 + Tailwind (termasuk `/dashboard/analitik-ml`, unggah dokumen RAG, status FAISS, & log AI) |
| **Evaluasi Guardrail Chatbot OOD** | `respondToMessage` (`LangGraph + OpenRouter`) | **10 / 10 Ditolak Sopan** | Uji 10 pertanyaan di luar domain depot air minum |
| **Integrasi Produksi Live** | `Vercel`, `Render`, `Streamlit Cloud` | **Semua Aktif (`200 OK`)** | Halaman web & dashboard owner, OpenAPI `/docs` 6 endpoint, dan dashboard evaluasi 4 model Streamlit |

---

## Transaksi, Peran, dan Laporan Excel

- **Hasil Uji:** **16 / 16 Lulus** (5 suite di [`backend/tests/api.test.js`](../backend/tests/api.test.js))
- **Apa yang Dibuktikan:**
  1. Login pemilik/kasir via Better Auth berhasil; endpoint privat menolak akses tanpa sesi (`401`); kasir ditolak (`403`) saat membuka laporan Owner; akun nonaktif ditolak login; `trustedOrigins` frontend terverifikasi.
  2. Total transaksi **selalu dihitung di server** dari harga katalog aktif (angka manipulatif dari klien diabaikan), produk nonaktif ditolak (`422`), perubahan harga produk baru tidak merusak riwayat transaksi lama, kasir tidak bisa membaca transaksi milik kasir lain, berkas bukti non-gambar ditolak, dan transaksi yang dibatalkan keluar dari agregasi omzet.
  3. Rekap harian cocok 100% dengan penjumlahan manual dan endpoint `GET /api/reports/export` menghasilkan berkas **Excel `.xlsx`** 3 worksheet (`Ringkasan`, `Rekap Harian`, `Transaksi`) dengan header ZIP `PK` yang valid.
  4. Jam operasional depot tersimpan dan terbaca kembali dengan utuh.

---

## Bukti QRIS Statis dan SumoPod Sandbox

- **Hasil Uji QRIS Statis & Kualitas Air:** **5 / 5 Lulus** ([`backend/tests/features.test.js`](../backend/tests/features.test.js))
- **Hasil Uji SumoPod QRIS Sandbox:** **6 / 6 Lulus** ([`backend/tests/payment.test.js`](../backend/tests/payment.test.js))
- **Apa yang Dibuktikan:**
  1. **Upload & Validasi QRIS Statis Owner:** Berkas teks yang menyamar sebagai PNG ditolak `422` lewat validasi *magic bytes*; unggahan PNG/JPEG/WebP asli + nama pemilik (`qrisMerchantName`) tersimpan di PostgreSQL; `GET /api/depot-profile` mengembalikan flag `hasCustomQris` tanpa membocorkan string base64; `GET /api/public/qris.png` langsung menyajikan barcode terbaru dan `DELETE /api/depot-profile/qris` mengembalikannya ke QRIS bawaan sistem.
  2. **Catatan Operasional QRIS:** Pengajuan akun merchant produksi pada payment gateway pihak ketiga (SumoPod) tidak disetujui, sehingga operasional live menggunakan **QRIS Statis kustom + unggah bukti transfer + verifikasi berbantuan Vision AI OCR**, sementara modul sandbox SumoPod tetap lulus `6/6` pengujian webhook (`X-Webhook-Token` & HMAC `Svix` signature) sebagai kesiapan infrastruktur masa depan.

---

## Chatbot LangGraph dan Uji Out-of-Context

- **Hasil Uji LangGraph StateGraph:** **3 / 3 Lulus** ([`backend/tests/agent.test.js`](../backend/tests/agent.test.js))
- **Hasil Uji Sistem RAG (Upload PDF/Teks, Chunking, FAISS + DB Fallback), AI History DB, & Proxy ML:** **6 / 6 Lulus** ([`backend/tests/ai-rag-history.test.js`](../backend/tests/ai-rag-history.test.js))
- **Hasil Uji Endpoint & Pengaturan AI:** **9 / 9 Lulus** ([`backend/tests/ai.test.js`](../backend/tests/ai.test.js))
- **Hasil Uji 10 Pertanyaan Out-of-Context:** **10 / 10 Ditolak Sopan** (ringkasan penuh tersedia di [`README.md`](../README.md#uji-batasan-chatbot-out-of-context))
- **Apa yang Dibuktikan:**
  1. `respondToMessage` menjalankan graf stateful LangGraph (`START -> prepare_context -> agent <-> tools -> END`), memanggil tools, mengobservasi hasil JSON tool, lalu menghasilkan jawaban akhir.
  2. Jika model OpenRouter menolak parameter `tools`, graf otomatis *fallback* ke mode chat tanpa tools sehingga layanan tidak putus.
  3. Role `STAFF` dilarang mengubah pengaturan model (`403`); `OWNER` dapat membaca dan mengganti model/temperature/prompt secara dinamis; pesan kosong (`400`) dan ketiadaan API key (`503`) ditangani rapi.
  4. Pengujian langsung 10 pertanyaan di luar domain usaha (presiden, koding Python quick sort, perkalian 25x17, Piala Dunia, resep nasi goreng, relativitas Einstein, ibu kota Jepang, film horor, terjemahan Perancis, resep obat) seluruhnya ditolak dengan sopan oleh asisten dan diarahkan kembali ke layanan depot.

---

## Bot WhatsApp dan Telegram Omnichannel

- **Hasil Uji WhatsApp & Rule Engine:** **23 / 23 Lulus** (6 suite di [`backend/tests/whatsapp.test.js`](../backend/tests/whatsapp.test.js))
- **Hasil Uji Webhook, Kirim QRIS, & Terima Foto Struk Telegram:** Lulus pada [`backend/tests/features.test.js`](../backend/tests/features.test.js)
- **Apa yang Dibuktikan:**
  1. Parser pesan bahasa Indonesia mengekstrak jumlah galon, ukuran liter vs kuantitas, alamat, dan metode bayar secara akurat tanpa mengarang item di luar katalog.
  2. Webhook WhatsApp dan Telegram menolak token/secret palsu, menghindari duplikasi pemrosesan webhook, mencegah *anti-loop* pantulan nomor sendiri, dan mendukung *human handover* saat admin membalas manual.
  3. Bot Telegram yang menerima pesanan `NON_TUNAI` otomatis mengirimkan **foto barcode QRIS** ke pelanggan, serta memproses foto bukti transfer balasan langsung menjadi lampiran pesanan di dashboard.

---

## Vision AI OCR dan Inspeksi Air

- **Hasil Uji Vision AI:** **5 / 5 Lulus** ([`backend/tests/vision.test.js`](../backend/tests/vision.test.js))
- **Hasil Uji Alur Kualitas Air & Servis Filter:** Lulus pada [`backend/tests/features.test.js`](../backend/tests/features.test.js)
- **Apa yang Dibuktikan:**
  1. `analyzePaymentProof` menandai dengan tepat tiga skenario bukti transfer: **`COCOK`** (nominal struk sama dengan tagihan), **`NOMINAL_BEDA`** (angka transfer berbeda), dan **`BUKAN_STRUK`** (gambar bukan bukti transfer).
  2. `describeWaterPhoto` menandai `isWaterSample = false` ketika pengguna mengunggah foto non-air (misalnya tangkapan layar rapat daring), agar sistem memberi peringatan jujur pada pemeriksaan air.
  3. Endpoint `/api/water-quality/checks` menggabungkan pengukuran pH/TDS + foto sampel ke layanan ML serta mencatat jadwal servis filter (`BACKWASH`/`REPLACE`).

---

## Layanan ML FastAPI dan Build Web

- **Hasil Uji Pytest Layanan Model:** **25 / 25 Lulus** ([`capstone-asah-2026-model/tests/`](https://github.com/raffayuda/capstone-asah-2026-model/tree/main/tests))
  - `tests/test_api.py` (`14/14`): `GET /` (overview API), `/health`, `/model-info`, `/classify` pada ke-6 kategori label, penolakan input kosong/spasi/`>500` char/`422`, dan respons `503` bila model hilang.
  - `tests/test_depot_ml.py` (`3/3`): `/depot-model-info` (konfirmasi backbone `mobilenet_v3_small+color` `596` dimensi, `selection_criterion: cross_dataset_mean_macro_f1`, `cross_dataset_metrics`, & `similarity_audit` aktif), `/predict-delivery-eta` (jarak jauh+hujan+macet menghasilkan menit lebih tinggi dari jarak dekat+cerah), dan `/predict-water-quality` (prediksi gabungan tabular + PNG menghasilkan status `AMAN`).
  - `tests/test_model_service.py` (`7/7`): Validasi threshold (`0.60`, `0.999`, `0.0`), pengurutan alternatif, dan normalisasi input.
  - `tests/test_rag.py` (`1/1`): Siklus lengkap FAISS `IndexFlatIP` (`/rag/status`, `/rag/sync`, `/rag/search` kosinus, filter `source_types`, validasi dimensi `400`, reset kosong).
- **Uji Panggilan Live Production Render (`https://capstone-asah-2026-model.onrender.com`):**
  - `GET /health` -> `{"status": "ok", "model_loaded": true, "model_version": "0.1.0", "depot_models_loaded": {"delivery_eta": true, "water_tabular": true, "water_image": true}}`
  - `POST /classify` (`"mau pesan 3 galon 19L antar ke jl merdeka bayar qris"`) -> `label: "pemesanan"`, `confidence: 0.8386`, `needs_clarification: false`
  - `POST /predict-delivery-eta` (`distance_km: 4.5, weather: "Clear", traffic_level: "Medium", time_of_day: "Morning", vehicle_type: "Scooter"`) -> `estimated_minutes: 28` (rentang `22–34` mnt, model `ridge`, MAE `6.1`)
  - `POST /predict-water-quality` (`ph: 7.2, tds_ppm: 45` + foto `test/Clean-samples/29.jpg`) -> `risk_status: "AMAN"`, `image_prediction.visual_label: "CLEAN"` (`clean_probability: 0.972`)

---

## Bukti Tangkapan Layar Aplikasi Live

Seluruh gambar di bawah diambil langsung dari layanan produksi live (`Vercel`, `Render`, dan `Streamlit Community Cloud`):

### 1. Website Publik & Pemesanan Online dengan Prediksi Delivery ETA ML
![Halaman Beranda](evidence/web-beranda.png)
![Form Pesan Online dan Estimasi ETA ML](evidence/web-pesan.png)

### 2. Dashboard Owner: Pengelolaan Foto QRIS Statis & Asisten Kualitas Air (ML + Vision AI)
![Kelola Foto QRIS Statis](evidence/dashboard-qris.png)
![Kualitas Air dan Filter RO](evidence/dashboard-kualitas-air.png)

### 3. Bot Telegram Omnichannel (Kirim QRIS + Terima Bukti Foto) & Laporan Ekspor Excel
![Dashboard Bot Telegram](evidence/dashboard-telegram.png)
![Dashboard Laporan dan Ekspor Excel](evidence/dashboard-laporan.png)

### 4. Layanan FastAPI Swagger Live (Render) & Dashboard Evaluasi 4 Model (Streamlit Cloud)
![Swagger OpenAPI Render](evidence/render-swagger.png)
![Dashboard Data Science Streamlit Cloud](evidence/streamlit-dashboard.png)

---

## Log Eksekusi Terminal Verbatim

### Backend Node.js (`npm test` — 73 / 73 Lulus, 19 Suite)

```text
> tirta-mandiri-backend@0.2.0 test
> node --test --test-concurrency=1 "tests/*.test.js"

▶ Agentic Tool-Calling Loop
  ✔ menjalankan loop Reason -> Tool Call -> Observe -> Final Reply (548.1039ms)
  ✔ fallback otomatis tanpa tools jika provider menolak parameter tools (22.5756ms)
  ✔ respondToMessage menjalankan StateGraph LangGraph (prepare_context -> agent <-> tools -> END) (1088.8742ms)
✔ Agentic Tool-Calling Loop (1661.2062ms)

▶ RAG Embedding, FAISS, AI History & ML Overview
  ✔ cosineSimilarity dan buildKnowledgeChunks bekerja deterministik (4.3305ms)
  ✔ owner menyinkronkan indeks RAG ke FAISS dan tersimpan di PostgreSQL (2265.6687ms)
  ✔ chatbot dashboard memakai RAG FAISS dan menyimpan riwayat ke AiInteractionLog (1081.5933ms)
  ✔ routing keluhan, riwayat publik berbasis sessionId, dan fallback cosine DB (413.648ms)
  ✔ proxy /api/ml/overview mengembalikan info model dari layanan ML (322.5942ms)
  ✔ owner mengunggah dokumen teks/PDF ke Knowledge Base RAG, di-chunk ke FAISS, dan dihapus bersih (3704.5135ms)
✔ RAG Embedding, FAISS, AI History & ML Overview (8797.6082ms)

▶ status AI (2/2 lulus)
▶ pengaturan model AI (4/4 lulus)
▶ chatbot (3/3 lulus)
▶ autentikasi (4/4 lulus)
▶ keamanan origin (trustedOrigins) (2/2 lulus)
▶ transaksi (7/7 lulus)
▶ laporan (2/2 lulus — termasuk ekspor Excel .xlsx valid PK)
▶ informasi depot (1/1 lulus)
▶ Delivery ETA, Water Quality, & Telegram Bot (5/5 lulus)
▶ SumoPod QRIS Sandbox Payment (6/6 lulus)
▶ Vision AI Helper (Water Inspection & Payment Proof OCR) (5/5 lulus)
▶ penguraian pesan menjadi draf (5/5 lulus)
▶ webhook WhatsApp (4/4 lulus)
▶ pesanan WhatsApp di dashboard (5/5 lulus)
▶ pesan WhatsApp (3/3 lulus)
▶ penentuan maksud & balasan aturan (4/4 lulus)
▶ human handover & continuous order extraction (2/2 lulus)

ℹ tests 73
ℹ suites 19
ℹ pass 73
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 120132.1619
```

### Python ML & NLP Service (`pytest -v` — 25 / 25 Lulus)

```text
============================= test session starts =============================
platform win32 -- Python 3.11.3, pytest-8.3.4, pluggy-1.7.0
rootdir: C:\mycode\capstone-dicoding\services\message-classifier
configfile: pytest.ini
testpaths: tests
plugins: anyio-4.15.1, platformdirs-4.14.9
collected 25 items

tests\test_api.py ..............                                         [ 56%]
tests\test_depot_ml.py ...                                               [ 68%]
tests\test_model_service.py .......                                      [ 96%]
tests\test_rag.py .                                                      [100%]

============================= 25 passed in 6.44s ==============================
```

### Frontend Web Build (`vite build`)

```text
> tirta-mandiri-frontend@0.1.0 build
> vite build

vite v8.3.4 building client environment for production...
transforming...
✓ 2210 modules transformed.
dist/index.html                                                       1.00 kB │ gzip:   0.49 kB
dist/assets/index-B8o2aDTF.css                                       89.41 kB │ gzip:  26.75 kB
dist/assets/index-WkMwRHbm.js                                     1,040.10 kB │ gzip: 305.82 kB
✓ built in 0.78s
```
