import { zodResolver } from '@hookform/resolvers/zod'
import { Boxes, PlusCircle, Power } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { PageHeader } from '@/components/page-header'
import { AsyncBoundary, EmptyState } from '@/components/state-blocks'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { api, endpoints, pickItems } from '@/lib/api'
import { useAuth } from '@/context/auth-context'
import { useApiResource } from '@/hooks/useApiResource'
import { formatRupiah } from '@/lib/format'

const schema = z.object({
  name: z.string().min(2, 'Nama produk minimal 2 karakter').max(120, 'Nama terlalu panjang'),
  description: z.string().max(500, 'Deskripsi terlalu panjang').optional(),
  price: z.coerce
    .number({ invalid_type_error: 'Harga harus berupa angka' })
    .int('Harga harus bilangan bulat rupiah')
    .min(0, 'Harga tidak boleh negatif'),
})

export function LayananManagement() {
  const { isOwner } = useAuth()
  const [editing, setEditing] = useState(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  const products = useApiResource(({ signal }) => api.get(endpoints.products, { signal }))
  const items = pickItems(products.data)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema) })

  function openCreate() {
    reset({ name: '', description: '', price: '' })
    setEditing(null)
    setDialogOpen(true)
  }

  function openEdit(product) {
    reset({
      name: product.name,
      description: product.description ?? '',
      price: String(product.price),
    })
    setEditing(product)
    setDialogOpen(true)
  }

  async function onSubmit(values) {
    const payload = {
      name: values.name.trim(),
      description: values.description?.trim() || null,
      price: Number(values.price),
    }

    try {
      if (editing) {
        await api.patch(`${endpoints.products}/${editing.id}`, payload)
        toast.success('Produk diperbarui')
      } else {
        await api.post(endpoints.products, payload)
        toast.success('Produk ditambahkan')
      }
      setDialogOpen(false)
      products.reload()
    } catch (error) {
      toast.error(error.message)
    }
  }

  async function toggleStatus(product) {
    try {
      await api.patch(`${endpoints.products}/${product.id}`, {
        isActive: !product.isActive,
      })
      toast.success(
        product.isActive ? 'Produk dinonaktifkan' : 'Produk diaktifkan kembali',
      )
      products.reload()
    } catch (error) {
      toast.error(error.message)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Layanan & Harga"
        description="Kelola produk yang dijual. Produk nonaktif tidak dapat dipilih saat mencatat transaksi."
        actions={
          isOwner && (
            <Button onClick={openCreate}>
              <PlusCircle aria-hidden="true" />
              Tambah Produk
            </Button>
          )
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Daftar Produk</CardTitle>
          <CardDescription>
            Perubahan harga tidak mengubah harga historis pada transaksi yang sudah
            tercatat.
          </CardDescription>
        </CardHeader>

        <CardContent className="px-0 pb-0">
          <AsyncBoundary
            loading={products.loading}
            error={products.error}
            onRetry={products.reload}
            isEmpty={items.length === 0}
            loadingRows={4}
            emptyState={
              <div className="p-5">
                <EmptyState
                  icon={Boxes}
                  title="Belum ada produk"
                  description={
                    isOwner
                      ? 'Tambahkan produk pertama untuk mulai mencatat transaksi.'
                      : 'Pemilik depot belum menambahkan produk.'
                  }
                  action={
                    isOwner && (
                      <Button size="sm" onClick={openCreate}>
                        Tambah Produk
                      </Button>
                    )
                  }
                />
              </div>
            }
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nama</TableHead>
                  <TableHead>Deskripsi</TableHead>
                  <TableHead className="text-right">Harga</TableHead>
                  <TableHead>Status</TableHead>
                  {isOwner && <TableHead className="text-right">Aksi</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((product) => (
                  <TableRow key={product.id}>
                    <TableCell className="font-medium text-slate-900">
                      {product.name}
                    </TableCell>
                    <TableCell className="max-w-sm text-slate-500">
                      {product.description || '-'}
                    </TableCell>
                    <TableCell className="text-right font-semibold text-slate-900">
                      {formatRupiah(product.price)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={product.isActive ? 'success' : 'neutral'}>
                        {product.isActive ? 'Aktif' : 'Nonaktif'}
                      </Badge>
                    </TableCell>
                    {isOwner && (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEdit(product)}
                          >
                            Ubah
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button size="sm" variant="ghost">
                                <Power aria-hidden="true" />
                                {product.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>
                                  {product.isActive ? 'Nonaktifkan' : 'Aktifkan'} produk?
                                </AlertDialogTitle>
                                <AlertDialogDescription>
                                  {product.isActive
                                    ? 'Produk tidak akan bisa dipilih pada transaksi baru. Riwayat transaksi lama tidak berubah.'
                                    : 'Produk akan dapat dipilih kembali saat mencatat transaksi baru.'}
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Batal</AlertDialogCancel>
                                <AlertDialogAction onClick={() => toggleStatus(product)}>
                                  Ya, lanjutkan
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </AsyncBoundary>
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing ? 'Ubah Produk' : 'Tambah Produk'}
            </DialogTitle>
            <DialogDescription>
              Harga disimpan sebagai bilangan bulat rupiah.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Nama Produk</Label>
              <Input
                id="name"
                placeholder="Contoh: Galon 19 Liter"
                aria-invalid={Boolean(errors.name)}
                {...register('name')}
              />
              {errors.name && (
                <p className="text-xs text-red-600">{errors.name.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">Deskripsi (opsional)</Label>
              <Textarea
                id="description"
                placeholder="Keterangan singkat produk"
                aria-invalid={Boolean(errors.description)}
                {...register('description')}
              />
              {errors.description && (
                <p className="text-xs text-red-600">{errors.description.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="price">Harga (Rp)</Label>
              <Input
                id="price"
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                placeholder="Contoh: 5000"
                aria-invalid={Boolean(errors.price)}
                {...register('price')}
              />
              {errors.price && (
                <p className="text-xs text-red-600">{errors.price.message}</p>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" loading={isSubmitting}>
                Simpan
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}