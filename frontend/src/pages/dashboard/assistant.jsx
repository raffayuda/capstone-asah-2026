import { Link } from 'react-router-dom'
import { Settings2 } from 'lucide-react'

import { ChatPanel } from '@/components/chat-panel'
import { PageHeader } from '@/components/page-header'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { useApiResource } from '@/hooks/useApiResource'
import { useAuth } from '@/context/auth-context'
import { api, endpoints } from '@/lib/api'

export function Assistant() {
  const { isOwner } = useAuth()
  const { data, loading } = useApiResource(({ signal }) =>
    api.get(endpoints.aiStatus, { signal }),
  )

  const status = data?.data ?? null
  const enabled = status?.enabled ?? false

  return (
    <div className="space-y-6">
      <PageHeader
        title="Asisten Depot"
        description="Tanya informasi depot seperti harga, jam operasional, dan layanan. Jawaban bersumber dari data depot."
        actions={
          isOwner ? (
            <Button asChild variant="outline">
              <Link to="/dashboard/pengaturan-ai">
                <Settings2 aria-hidden="true" />
                Pengaturan model
              </Link>
            </Button>
          ) : null
        }
      />

      {!loading && !enabled && (
        <Alert variant="warning">
          <AlertTitle>Model generatif belum dikonfigurasi</AlertTitle>
          <AlertDescription>
            Isi <code className="font-mono">OPENROUTER_API_KEY</code> pada environment
            backend, lalu pilih model di halaman pengaturan model. Asisten akan aktif
            setelah kunci API tersedia.
          </AlertDescription>
        </Alert>
      )}

      {!loading && enabled && (
        <Alert variant="info">
          <AlertTitle>Model aktif: {status?.model}</AlertTitle>
          <AlertDescription>
            {status?.modelSource === 'database'
              ? 'Model ini diatur dari dashboard (pengaturan model).'
              : 'Model ini berasal dari environment variable OPENROUTER_MODEL.'}
            {status?.classifierConfigured
              ? ' Klasifikasi maksud pesan (layanan FastAPI) aktif sebagai tahap awal.'
              : ' Layanan klasifikasi maksud pesan belum dikonfigurasi (AI_SERVICE_URL), jawaban memakai seluruh konteks depot.'}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Percakapan</CardTitle>
          <CardDescription>
            Asisten hanya menjawab dari informasi resmi depot dan tidak dapat membuat
            transaksi atau mengonfirmasi pembayaran.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ChatPanel
            endpoint={endpoints.aiChat}
            disabled={!enabled}
            disabledReason="Model generatif belum dikonfigurasi."
            showMeta
            emptyHint="Tanyakan harga, jam operasional, layanan, atau alamat depot."
          />
        </CardContent>
      </Card>
    </div>
  )
}
