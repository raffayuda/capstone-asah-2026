// Entry point untuk Vercel (preset "express").
//
// Preset Express Vercel mencari berkas `app.js`, `index.js`, atau `server.js`
// pada akar service dan memakai **default export**-nya sebagai handler.
//
// `src/app.js` sengaja TIDAK cocok untuk itu: ia mengekspor factory `createApp`
// (dipakai pengujian dan `src/server.js`). Berkas ini mengekspor instance
// Express yang sudah siap dipakai.
import { createApp } from './src/app.js'

const app = createApp()

export default app
