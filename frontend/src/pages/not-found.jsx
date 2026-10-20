import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'

export function NotFound() {
  return (
    <div className="flex min-h-svh flex-col justify-center bg-paper px-5 sm:px-8">
      <div className="mx-auto w-full max-w-[520px]">
        <p className="label-mono text-accent">Error 404</p>
        <h1 className="display-page mt-5 text-ink">Halaman tidak ditemukan.</h1>
        <p className="mt-4 max-w-[44ch] text-[13.5px] leading-7 text-muted">
          Alamat yang Anda tuju tidak tersedia atau sudah dipindahkan. Kembali ke
          beranda untuk melihat layanan dan informasi depot.
        </p>
        <div className="mt-8 flex flex-wrap gap-2">
          <Button asChild size="lg">
            <Link to="/">Kembali ke beranda</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link to="/layanan">Lihat layanan</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}
