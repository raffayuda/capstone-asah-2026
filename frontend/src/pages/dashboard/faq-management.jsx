import { HelpCircle, PlusCircle, Save, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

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
import { Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { api, endpoints, pickItems } from '@/lib/api'
import { useAuth } from '@/context/auth-context'
import { useApiResource } from '@/hooks/useApiResource'

const emptyForm = { id: null, question: '', answer: '', isPublished: true }

export function FaqManagement() {
  const { isOwner } = useAuth()
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)

  const faqs = useApiResource(({ signal }) => api.get(endpoints.faqs, { signal }))
  const items = pickItems(faqs.data)

  async function onSubmit(event) {
    event.preventDefault()

    if (form.question.trim().length < 5) {
      toast.error('Pertanyaan minimal 5 karakter')
      return
    }

    if (form.answer.trim().length < 5) {
      toast.error('Jawaban minimal 5 karakter')
      return
    }

    setSaving(true)
    try {
      const payload = {
        question: form.question.trim(),
        answer: form.answer.trim(),
        isPublished: form.isPublished,
      }

      if (form.id) {
        await api.patch(`${endpoints.faqs}/${form.id}`, payload)
        toast.success('FAQ diperbarui')
      } else {
        await api.post(endpoints.faqs, payload)
        toast.success('FAQ ditambahkan')
      }

      setForm(emptyForm)
      faqs.reload()
    } catch (error) {
      toast.error(error.message)
    } finally {
      setSaving(false)
    }
  }

  async function togglePublished(faq) {
    try {
      await api.patch(`${endpoints.faqs}/${faq.id}`, {
        isPublished: !faq.isPublished,
      })
      faqs.reload()
    } catch (error) {
      toast.error(error.message)
    }
  }

  async function remove(faq) {
    try {
      await api.delete(`${endpoints.faqs}/${faq.id}`)
      toast.success('FAQ dihapus')
      if (form.id === faq.id) setForm(emptyForm)
      faqs.reload()
    } catch (error) {
      toast.error(error.message)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="FAQ"
        description="Kelola pertanyaan yang ditampilkan pada halaman publik. Jawaban akan menjadi sumber pengetahuan untuk asisten depot."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>{form.id ? 'Ubah FAQ' : 'Tambah FAQ'}</CardTitle>
            <CardDescription>Tulis pertanyaan dan jawaban yang terverifikasi.</CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={onSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="question">Pertanyaan</Label>
                <Textarea
                  id="question"
                  value={form.question}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, question: event.target.value }))
                  }
                  placeholder="Contoh: Apakah bisa kirim ke alamat?"
                  className="min-h-20"
                  disabled={!isOwner}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="answer">Jawaban</Label>
                <Textarea
                  id="answer"
                  value={form.answer}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, answer: event.target.value }))
                  }
                  placeholder="Jawaban singkat dan jelas"
                  className="min-h-32"
                  disabled={!isOwner}
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="faq-published" className="font-normal">
                  Tampilkan di halaman publik
                </Label>
                <Switch
                  id="faq-published"
                  checked={form.isPublished}
                  disabled={!isOwner}
                  onCheckedChange={(value) =>
                    setForm((current) => ({ ...current, isPublished: value }))
                  }
                />
              </div>

              <div className="flex gap-2">
                <Button type="submit" className="flex-1" loading={saving} disabled={!isOwner}>
                  <Save aria-hidden="true" />
                  Simpan
                </Button>
                {form.id && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setForm(emptyForm)}
                  >
                    Batal
                  </Button>
                )}
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Daftar FAQ</CardTitle>
            <CardDescription>
              {items.length} pertanyaan tercatat.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <AsyncBoundary
              loading={faqs.loading}
              error={faqs.error}
              onRetry={faqs.reload}
              isEmpty={items.length === 0}
              loadingRows={4}
              emptyState={
                <EmptyState
                  icon={HelpCircle}
                  title="Belum ada FAQ"
                  description="Tambahkan pertanyaan pertama untuk ditampilkan pada halaman publik."
                  action={
                    isOwner && (
                      <Button size="sm" onClick={() => setForm(emptyForm)}>
                        <PlusCircle aria-hidden="true" />
                        Tambah FAQ
                      </Button>
                    )
                  }
                />
              }
            >
              <ul className="space-y-3">
                {items.map((faq) => (
                  <li
                    key={faq.id}
                    className="rounded-xl border border-slate-200 p-4"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="font-semibold text-slate-900">{faq.question}</p>
                        <p className="mt-1 text-sm text-slate-600">{faq.answer}</p>
                      </div>
                      <Badge variant={faq.isPublished ? 'success' : 'neutral'}>
                        {faq.isPublished ? 'Publik' : 'Tersembunyi'}
                      </Badge>
                    </div>

                    {isOwner && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setForm({
                              id: faq.id,
                              question: faq.question,
                              answer: faq.answer,
                              isPublished: faq.isPublished,
                            })
                          }
                        >
                          Ubah
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => togglePublished(faq)}
                        >
                          {faq.isPublished ? 'Sembunyikan' : 'Tampilkan'}
                        </Button>

                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button size="sm" variant="ghost">
                              <Trash2 aria-hidden="true" />
                              Hapus
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Hapus FAQ ini?</AlertDialogTitle>
                              <AlertDialogDescription>
                                Pertanyaan akan dihapus permanen dari halaman publik.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Batal</AlertDialogCancel>
                              <AlertDialogAction onClick={() => remove(faq)}>
                                Hapus
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </AsyncBoundary>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}