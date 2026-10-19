import { zodResolver } from '@hookform/resolvers/zod'
import { ShieldCheck, UserPlus, Users } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { PageHeader } from '@/components/page-header'
import { AsyncBoundary, EmptyState } from '@/components/state-blocks'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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
import { ROLES, ROLE_LABEL } from '@/lib/constants'
import { formatDate } from '@/lib/format'

const schema = z.object({
  name: z.string().min(2, 'Nama minimal 2 karakter').max(80, 'Nama terlalu panjang'),
  username: z
    .string()
    .min(3, 'Username minimal 3 karakter')
    .max(40, 'Username terlalu panjang')
    .regex(/^[a-z0-9._-]+$/i, 'Username hanya boleh huruf, angka, titik, garis, dan garis bawah'),
  password: z.string().min(8, 'Kata sandi minimal 8 karakter'),
  role: z.enum([ROLES.OWNER, ROLES.STAFF]),
})

export function Pengguna() {
  const { user: currentUser } = useAuth()
  const [dialogOpen, setDialogOpen] = useState(false)

  const users = useApiResource(({ signal }) =>
    api.get(endpoints.users, { params: { pageSize: 50 }, signal }),
  )
  const items = pickItems(users.data)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: '', username: '', password: '', role: ROLES.STAFF },
  })

  function openDialog() {
    reset({ name: '', username: '', password: '', role: ROLES.STAFF })
    setDialogOpen(true)
  }

  async function onSubmit(values) {
    try {
      await api.post(endpoints.users, {
        name: values.name.trim(),
        username: values.username.trim().toLowerCase(),
        password: values.password,
        role: values.role,
      })
      toast.success('Pengguna berhasil dibuat')
      setDialogOpen(false)
      users.reload()
    } catch (error) {
      toast.error(error.message)
    }
  }

  async function toggleActive(target) {
    try {
      await api.patch(`${endpoints.users}/${target.id}`, { isActive: !target.isActive })
      toast.success(target.isActive ? 'Akun dinonaktifkan' : 'Akun diaktifkan')
      users.reload()
    } catch (error) {
      toast.error(error.message)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengguna Internal"
        description="Kelola akses petugas kasir. Penempatan role baru perlu persetujuan pemilik depot."
        actions={
          <Button onClick={openDialog}>
            <UserPlus aria-hidden="true" />
            Tambah Pengguna
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Daftar Pengguna</CardTitle>
          <CardDescription>
            Hanya pengguna internal yang dapat mengakses dashboard, transaksi, dan bukti
            pembayaran.
          </CardDescription>
        </CardHeader>

        <CardContent className="px-0 pb-0">
          <AsyncBoundary
            loading={users.loading}
            error={users.error}
            onRetry={users.reload}
            isEmpty={items.length === 0}
            loadingRows={3}
            emptyState={
              <div className="p-5">
                <EmptyState
                  icon={Users}
                  title="Belum ada pengguna"
                  description="Tambahkan petugas kasir untuk mulai mencatat transaksi."
                />
              </div>
            }
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nama</TableHead>
                  <TableHead>Username</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Dibuat</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium text-slate-900">{row.name}</TableCell>
                    <TableCell className="text-slate-600">{row.username}</TableCell>
                    <TableCell>
                      <Badge variant={row.role === ROLES.OWNER ? 'info' : 'secondary'}>
                        {ROLE_LABEL[row.role] ?? row.role}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={row.isActive ? 'success' : 'neutral'}>
                        {row.isActive ? 'Aktif' : 'Nonaktif'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-slate-500">
                      {formatDate(row.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={row.id === currentUser?.id}
                        onClick={() => toggleActive(row)}
                      >
                        {row.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                      </Button>
                    </TableCell>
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
            <DialogTitle>Tambah Pengguna Internal</DialogTitle>
            <DialogDescription>
              Akun dibuat dengan kata sandi awal. Password tidak pernah ditampilkan
              kembali setelah disimpan.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Nama</Label>
              <Input
                id="name"
                aria-invalid={Boolean(errors.name)}
                {...register('name')}
              />
              {errors.name && (
                <p className="text-xs text-red-600">{errors.name.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="username">Username</Label>
              <Input
                id="username"
                autoComplete="off"
                aria-invalid={Boolean(errors.username)}
                {...register('username')}
              />
              {errors.username && (
                <p className="text-xs text-red-600">{errors.username.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Kata Sandi</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                aria-invalid={Boolean(errors.password)}
                {...register('password')}
              />
              {errors.password && (
                <p className="text-xs text-red-600">{errors.password.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label>Role</Label>
              <Select defaultValue={ROLES.STAFF} {...register('role')}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ROLES.STAFF}>{ROLE_LABEL.STAFF}</SelectItem>
                  <SelectItem value={ROLES.OWNER}>{ROLE_LABEL.OWNER}</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-slate-500">
                <ShieldCheck className="mr-1 inline size-3.5" aria-hidden="true" />
                Role pemilik memberi akses ke laporan, pengaturan, dan verifikasi
                pembayaran.
              </p>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Batal
              </Button>
              <Button type="submit" loading={isSubmitting}>
                Simpan Pengguna
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}