import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

// Font di-self-host lewat @fontsource agar tipografi tidak bergantung pada
// koneksi ke Google Fonts saat aplikasi dijalankan.
import '@fontsource-variable/space-grotesk'
import '@fontsource-variable/instrument-sans'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'

import App from './App.jsx'
import './index.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
