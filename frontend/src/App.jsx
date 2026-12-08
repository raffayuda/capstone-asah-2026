import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'

import { DashboardLayout } from '@/components/dashboard-layout'
import { ProtectedRoute } from '@/components/protected-route'
import { PublicLayout } from '@/components/public-layout'
import { AuthProvider } from '@/context/auth-context'
import { Beranda } from '@/pages/public/beranda'
import { ChatbotPublik } from '@/pages/public/chatbot'
import { FaqPublik } from '@/pages/public/faq'
import { LayananPublik } from '@/pages/public/layanan'
import { Login } from '@/pages/public/login'
import { PesanPublik } from '@/pages/public/pesan'
import { PesananSaya } from '@/pages/public/pesanan-saya'
import { PesananStatus } from '@/pages/public/pesanan-status'
import { Tentang } from '@/pages/public/tentang'
import { Dashboard } from '@/pages/dashboard/dashboard'
import { AnalitikMl } from '@/pages/dashboard/analitik-ml'
import { FaqManagement } from '@/pages/dashboard/faq-management'
import { InformasiDepot } from '@/pages/dashboard/informasi-depot'
import { KualitasAir } from '@/pages/dashboard/kualitas-air'
import { LayananManagement } from '@/pages/dashboard/layanan-management'
import { Laporan } from '@/pages/dashboard/laporan'
import { Pelanggan } from '@/pages/dashboard/pelanggan'
import { PengaturanAi } from '@/pages/dashboard/pengaturan-ai'
import { Pengguna } from '@/pages/dashboard/pengguna'
import { Pesanan } from '@/pages/dashboard/pesanan'
import { PesananDetail } from '@/pages/dashboard/pesanan-detail'
import { TelegramPage } from '@/pages/dashboard/telegram'
import { TransaksiBaru } from '@/pages/dashboard/transaksi-baru'
import { TransaksiDetail } from '@/pages/dashboard/transaksi-detail'
import { TransaksiList } from '@/pages/dashboard/transaksi-list'
import { Assistant } from '@/pages/dashboard/assistant'
import { NotFound } from '@/pages/not-found'

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route index element={<Beranda />} />
            <Route path="layanan" element={<LayananPublik />} />
            <Route path="tentang-kami" element={<Tentang />} />
            <Route path="faq" element={<FaqPublik />} />
            <Route path="chatbot" element={<ChatbotPublik />} />
            <Route path="pesan" element={<PesanPublik />} />
            <Route path="pesanan" element={<PesananSaya />} />
            <Route path="pesanan/:orderNumber" element={<PesananStatus />} />
          </Route>

          <Route path="login" element={<Login />} />

          <Route
            path="dashboard"
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="transaksi" element={<TransaksiList />} />
            <Route path="transaksi/baru" element={<TransaksiBaru />} />
            <Route path="transaksi/:id" element={<TransaksiDetail />} />
            <Route path="pesanan" element={<Pesanan />} />
            <Route path="pesanan/:id" element={<PesananDetail />} />
            <Route path="pelanggan" element={<Pelanggan />} />
            <Route
              path="laporan"
              element={
                <ProtectedRoute ownerOnly>
                  <Laporan />
                </ProtectedRoute>
              }
            />
            <Route path="layanan" element={<LayananManagement />} />
            <Route path="kualitas-air" element={<KualitasAir />} />
            <Route path="informasi-depot" element={<InformasiDepot />} />
            <Route path="faq" element={<FaqManagement />} />
            <Route
              path="pengguna"
              element={
                <ProtectedRoute ownerOnly>
                  <Pengguna />
                </ProtectedRoute>
              }
            />
            <Route path="chatbot" element={<Assistant />} />
            <Route path="telegram" element={<TelegramPage />} />
            <Route path="analitik-ml" element={<AnalitikMl />} />
            <Route
              path="pengaturan-ai"
              element={
                <ProtectedRoute ownerOnly>
                  <PengaturanAi />
                </ProtectedRoute>
              }
            />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>

        <Toaster position="top-right" richColors closeButton />
      </AuthProvider>
    </BrowserRouter>
  )
}