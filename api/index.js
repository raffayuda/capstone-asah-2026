// Entry serverless untuk Vercel.
//
// Semua permintaan /api/* diarahkan ke berkas ini melalui rewrites di
// vercel.json. Aplikasi Express yang sama dipakai di lokal, sehingga tidak ada
// logika yang diduplikasi.
import { createApp } from '../backend/src/app.js'

const app = createApp()

export default function handler(req, res) {
  // Jaga-jaga: sebagian konfigurasi platform menanggalkan awalan /api dari
  // path yang diterima runtime. Aplikasi Express mengharapkan path lengkap.
  const url = req.url || '/'
  if (!url.startsWith('/api')) {
    req.url = `/api${url.startsWith('/') ? '' : '/'}${url}`
  }

  return app(req, res)
}
