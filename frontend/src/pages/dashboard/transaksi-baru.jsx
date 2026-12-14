import {
  Camera,
  FileImage,
  ListPlus,
  Minus,
  Plus,
  ShoppingCart,
  Sparkles,
  SwitchCamera,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'

import { PageHeader } from '@/components/page-header'
import { AsyncBoundary } from '@/components/state-blocks'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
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
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table'
import { useApiResource } from '@/hooks/useApiResource'
import { api, endpoints, pickItems } from '@/lib/api'
import {
  ACCEPTED_PAYMENT_PROOF_TYPES,
  FULFILLMENT_TYPES,
  MAX_PAYMENT_PROOF_SIZE,
  PAYMENT_METHODS,
} from '@/lib/constants'
import { formatRupiah } from '@/lib/format'
import {
  parseTransactionNoteLine,
  parseTransactionNoteLines,
} from '@/lib/transaction-note-parser'

const QUICK_EXAMPLES = [
  'Pak rohman beli galon 6 liter',
  'Bu Siti 2 galon 19L antar Jl. Melati 5 non tunai belum lunas',
  '1. Pak Rohman beli galon 6 liter\n2. Ibu Ani 2 galon 19L antar Jl. Mawar 8 non tunai belum lunas',
]

function createQueueId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function validateImageFile(file) {
  if (!file) return 'Pilih berkas gambar terlebih dahulu.'
  if (!ACCEPTED_PAYMENT_PROOF_TYPES.includes(file.type)) {
    return 'Format berkas harus JPEG, PNG, atau WebP.'
  }
  if (file.size > MAX_PAYMENT_PROOF_SIZE) {
    return 'Ukuran berkas maksimal 5 MB.'
  }
  return null
}

function computeEntryPreviewTotal(entry, deliveryFeeAmount) {
  const itemsTotal = (entry.items || []).reduce(
    (sum, item) => sum + (item.unitPrice ?? item.price ?? 0) * item.quantity,
    0,
  )
  const fee =
    entry.fulfillmentType === 'DELIVERY' && entry.includeDeliveryFee && deliveryFeeAmount > 0
      ? deliveryFeeAmount
      : 0
  return itemsTotal + fee
}

export function TransaksiBaru() {
  const proofInputRef = useRef(null)
  const notePhotoInputRef = useRef(null)
  const videoRef = useRef(null)
  const streamRef = useRef(null)

  const [quickText, setQuickText] = useState('')
  const [scanPhotoPreview, setScanPhotoPreview] = useState(null)
  const [scanPhotoFile, setScanPhotoFile] = useState(null)
  const [scanningNote, setScanningNote] = useState(false)
  const [scanTranscript, setScanTranscript] = useState('')

  const [cameraOpen, setCameraOpen] = useState(false)
  const [facingMode, setFacingMode] = useState('environment')
  const [cameraError, setCameraError] = useState(null)

  // State form entri saat ini
  const [items, setItems] = useState([])
  const [selectedProductId, setSelectedProductId] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [fulfillmentType, setFulfillmentType] = useState('PICKUP')
  const [address, setAddress] = useState('')
  const [includeDeliveryFee, setIncludeDeliveryFee] = useState(true)
  const [paymentMethod, setPaymentMethod] = useState('TUNAI')
  const [isSettled, setIsSettled] = useState(true)
  const [notes, setNotes] = useState('')
  const [proofFile, setProofFile] = useState(null)
  const [proofError, setProofError] = useState(null)

  // Antrean batch (> 1 data sebelum submit, atau 1 data lalu kirim sekaligus)
  const [queueEntries, setQueueEntries] = useState([])
  const [submittingSingle, setSubmittingSingle] = useState(false)
  const [submittingBatch, setSubmittingBatch] = useState(false)
  const [submissionResult, setSubmissionResult] = useState(null)

  const products = useApiResource(({ signal }) =>
    api.get(endpoints.products, { params: { isActive: true }, signal }),
  )
  const orderConfig = useApiResource(({ signal }) =>
    api.get(endpoints.publicOrderConfig, { signal }),
  )

  const productList = pickItems(products.data)
  const deliveryFeeAmount = orderConfig.data?.data?.deliveryFee ?? 0

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setCameraOpen(false)
  }, [])

  useEffect(() => {
    return () => {
      if (scanPhotoPreview) URL.revokeObjectURL(scanPhotoPreview)
    }
  }, [scanPhotoPreview])

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
        streamRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current
      videoRef.current.play().catch(() => {})
    }
  }, [cameraOpen])

  const subtotalPreview = useMemo(
    () => items.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [items],
  )
  const activeDeliveryFee =
    fulfillmentType === 'DELIVERY' && includeDeliveryFee && deliveryFeeAmount > 0
      ? deliveryFeeAmount
      : 0
  const totalPreview = subtotalPreview + activeDeliveryFee

  const batchSummary = useMemo(() => {
    let transactionCount = 0
    let orderCount = 0
    let totalAmount = 0
    let emptyItemsCount = 0
    for (const entry of queueEntries) {
      if (entry.isSettled) transactionCount += 1
      else orderCount += 1
      if (!entry.items || entry.items.length === 0) emptyItemsCount += 1
      totalAmount += computeEntryPreviewTotal(entry, deliveryFeeAmount)
    }
    return {
      totalCount: queueEntries.length,
      transactionCount,
      orderCount,
      totalAmount,
      emptyItemsCount,
    }
  }, [queueEntries, deliveryFeeAmount])

  function resetCurrentForm() {
    setItems([])
    setSelectedProductId('')
    setQuantity(1)
    setCustomerName('')
    setCustomerPhone('')
    setFulfillmentType('PICKUP')
    setAddress('')
    setIncludeDeliveryFee(true)
    setPaymentMethod('TUNAI')
    setIsSettled(true)
    setNotes('')
    setProofFile(null)
    setProofError(null)
    if (proofInputRef.current) proofInputRef.current.value = ''
  }

  function applyParsedToForm(parsed, { preserveMissing = true } = {}) {
    if (!parsed) return

    if (parsed.items && parsed.items.length > 0) {
      setItems(
        parsed.items.map((item) => ({
          productId: item.productId,
          name: item.productName || item.name,
          price: item.unitPrice ?? item.price ?? 0,
          quantity: item.quantity,
        })),
      )
    } else if (!preserveMissing) {
      setItems([])
    }

    if (parsed.customerName || !preserveMissing) {
      setCustomerName(parsed.customerName || '')
    }
    if (parsed.customerPhone || !preserveMissing) {
      setCustomerPhone(parsed.customerPhone || '')
    }
    if (parsed.fulfillmentType) {
      setFulfillmentType(parsed.fulfillmentType)
      setIncludeDeliveryFee(parsed.fulfillmentType === 'DELIVERY')
    } else if (!preserveMissing) {
      setFulfillmentType('PICKUP')
    }
    if (parsed.address || !preserveMissing) {
      setAddress(parsed.address || '')
    }
    if (parsed.paymentMethod) {
      setPaymentMethod(parsed.paymentMethod)
    } else if (!preserveMissing) {
      setPaymentMethod('TUNAI')
    }
    if (typeof parsed.isSettled === 'boolean' && (parsed.isSettledExplicit || !preserveMissing)) {
      setIsSettled(parsed.isSettled)
    }
    if (!preserveMissing && parsed.notes) {
      setNotes(parsed.notes)
    }
  }

  function handleQuickTextChange(nextText) {
    setQuickText(nextText)
    const trimmed = nextText.trim()
    if (!trimmed) return

    // Untuk 1 baris ketikan, langsung auto-fill form agar terlihat real-time.
    const lines = trimmed.split(/\r?\n/).filter((line) => line.trim())
    if (lines.length === 1) {
      const parsed = parseTransactionNoteLine(lines[0], productList)
      if (parsed.hasRecognizedData) {
        applyParsedToForm(parsed, { preserveMissing: true })
      }
    }
  }

  function appendEntriesToQueue(rawEntries) {
    const formatted = rawEntries.map((entry) => ({
      queueId: createQueueId(),
      customerName: entry.customerName || '',
      customerPhone: entry.customerPhone || '',
      fulfillmentType: entry.fulfillmentType || 'PICKUP',
      address: entry.address || '',
      includeDeliveryFee:
        entry.fulfillmentType === 'DELIVERY' ? (entry.includeDeliveryFee ?? true) : false,
      paymentMethod: entry.paymentMethod || 'TUNAI',
      isSettled: typeof entry.isSettled === 'boolean' ? entry.isSettled : true,
      notes: entry.notes || '',
      items: (entry.items || []).map((item) => ({
        productId: item.productId,
        name: item.productName || item.name,
        price: item.unitPrice ?? item.price ?? 0,
        quantity: item.quantity,
      })),
      proofFile: entry.proofFile || null,
    }))
    setQueueEntries((prev) => [...prev, ...formatted])
    return formatted.length
  }

  function handleQuickTextToQueue() {
    const trimmed = quickText.trim()
    if (!trimmed) {
      toast.error('Ketik catatan transaksi terlebih dahulu.')
      return
    }
    const entries = parseTransactionNoteLines(trimmed, productList)
    if (entries.length === 0) {
      toast.error(
        'Belum ada baris yang terbaca sebagai transaksi. Sertakan nama produk (mis. "Pak rohman beli galon 6 liter").',
      )
      return
    }
    const addedCount = appendEntriesToQueue(entries)
    setQuickText('')
    toast.success(`${addedCount} data ditambahkan ke antrean submit`)
  }

  async function scanNotePhotoFile(file) {
    if (!file) return
    setScanningNote(true)
    setScanTranscript('')
    try {
      const formData = new FormData()
      formData.append('photo', file)
      const response = await api.upload(endpoints.transactionsParseNotes, formData)
      const payload = response?.data ?? {}
      const parsedEntries = Array.isArray(payload.entries) ? payload.entries : []
      setScanTranscript(payload.rawTranscript || '')

      if (parsedEntries.length === 0) {
        toast.warning(
          'Tidak ada baris transaksi yang terbaca otomatis. Periksa hasil transkrip atau isi manual.',
        )
        return
      }

      if (parsedEntries.length === 1 && queueEntries.length === 0) {
        applyParsedToForm(
          { ...parsedEntries[0], isSettledExplicit: true },
          { preserveMissing: false },
        )
        toast.success('1 catatan dari foto berhasil dibaca dan diisikan ke form')
      } else {
        appendEntriesToQueue(parsedEntries)
        toast.success(`${parsedEntries.length} catatan dari foto ditambahkan ke antrean`)
      }
    } catch (error) {
      toast.error(error.message || 'Gagal membaca foto catatan.')
    } finally {
      setScanningNote(false)
    }
  }

  function handleNotePhotoSelected(event) {
    const file = event.target.files?.[0]
    if (!file) return
    const err = validateImageFile(file)
    if (err) {
      toast.error(err)
      event.target.value = ''
      return
    }
    if (scanPhotoPreview) URL.revokeObjectURL(scanPhotoPreview)
    setScanPhotoFile(file)
    setScanPhotoPreview(URL.createObjectURL(file))
    scanNotePhotoFile(file)
    event.target.value = ''
  }

  async function startCamera(nextFacing = facingMode) {
    setCameraError(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      const msg = 'Browser tidak mendukung kamera langsung. Gunakan tombol Pilih Foto Catatan.'
      setCameraError(msg)
      toast.error(msg)
      return
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing } },
        audio: false,
      })
      streamRef.current = stream
      setFacingMode(nextFacing)
      setCameraOpen(true)
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        videoRef.current.play().catch(() => {})
      }
    } catch {
      const msg = 'Izin kamera ditolak atau kamera tidak tersedia di perangkat ini.'
      setCameraError(msg)
      toast.error(msg)
      setCameraOpen(false)
    }
  }

  function handleCaptureNotePhoto() {
    const video = videoRef.current
    if (!video || !video.videoWidth || !video.videoHeight) {
      toast.error('Kamera belum siap. Tunggu sebentar lalu jepret lagi.')
      return
    }

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          toast.error('Gagal mengambil gambar dari kamera.')
          return
        }
        const captured = new File([blob], `catatan-transaksi-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        })
        if (scanPhotoPreview) URL.revokeObjectURL(scanPhotoPreview)
        setScanPhotoFile(captured)
        setScanPhotoPreview(URL.createObjectURL(captured))
        stopCamera()
        scanNotePhotoFile(captured)
      },
      'image/jpeg',
      0.9,
    )
  }

  function addItem() {
    const product = productList.find((item) => item.id === selectedProductId)
    if (!product) {
      toast.error('Pilih produk terlebih dahulu')
      return
    }

    setItems((current) => {
      const existing = current.find((item) => item.productId === product.id)
      if (existing) {
        return current.map((item) =>
          item.productId === product.id
            ? { ...item, quantity: item.quantity + quantity }
            : item,
        )
      }
      return [
        ...current,
        { productId: product.id, name: product.name, price: product.price, quantity },
      ]
    })

    setQuantity(1)
  }

  function updateItemQuantity(productId, nextQty) {
    if (nextQty <= 0) {
      removeItem(productId)
      return
    }
    setItems((current) =>
      current.map((item) =>
        item.productId === productId ? { ...item, quantity: nextQty } : item,
      ),
    )
  }

  function removeItem(productId) {
    setItems((current) => current.filter((item) => item.productId !== productId))
  }

  function handleProofChange(event) {
    setProofError(null)
    const file = event.target.files?.[0]
    if (!file) {
      setProofFile(null)
      return
    }
    const err = validateImageFile(file)
    if (err) {
      setProofError(err)
      setProofFile(null)
      event.target.value = ''
      return
    }
    setProofFile(file)
  }

  function buildPayloadFromForm() {
    return {
      items: items.map((item) => ({
        productId: item.productId,
        quantity: Number(item.quantity),
      })),
      paymentMethod,
      notes: notes.trim() || null,
      customerName: customerName.trim() || null,
      customerPhone: customerPhone.trim() || null,
      fulfillmentType,
      address: fulfillmentType === 'DELIVERY' ? address.trim() || null : null,
      includeDeliveryFee: fulfillmentType === 'DELIVERY' ? includeDeliveryFee : false,
      isSettled,
    }
  }

  async function uploadEntryProof({ entryType, recordId, file }) {
    if (!file || !recordId) return true
    const formData = new FormData()
    formData.append('proof', file)
    const url =
      entryType === 'ORDER'
        ? `${endpoints.orders}/${recordId}/proof`
        : `${endpoints.transactions}/${recordId}/payment-proof`
    try {
      await api.upload(url, formData)
      return true
    } catch {
      return false
    }
  }

  function handleAddCurrentToQueue() {
    if (items.length === 0) {
      toast.error('Tambahkan minimal satu produk sebelum memasukkan ke antrean.')
      return
    }

    appendEntriesToQueue([
      {
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        fulfillmentType,
        address: fulfillmentType === 'DELIVERY' ? address.trim() : '',
        includeDeliveryFee: fulfillmentType === 'DELIVERY' ? includeDeliveryFee : false,
        paymentMethod,
        isSettled,
        notes: notes.trim(),
        items: items.map((item) => ({
          productId: item.productId,
          productName: item.name,
          unitPrice: item.price,
          quantity: item.quantity,
        })),
        proofFile,
      },
    ])

    resetCurrentForm()
    toast.success('Entri ditambahkan ke antrean submit')
  }

  function handleLoadQueueEntryToForm(entry) {
    setItems(
      (entry.items || []).map((item) => ({
        productId: item.productId,
        name: item.name,
        price: item.price ?? 0,
        quantity: item.quantity,
      })),
    )
    setCustomerName(entry.customerName || '')
    setCustomerPhone(entry.customerPhone || '')
    setFulfillmentType(entry.fulfillmentType || 'PICKUP')
    setAddress(entry.address || '')
    setIncludeDeliveryFee(
      entry.fulfillmentType === 'DELIVERY' ? (entry.includeDeliveryFee ?? true) : true,
    )
    setPaymentMethod(entry.paymentMethod || 'TUNAI')
    setIsSettled(typeof entry.isSettled === 'boolean' ? entry.isSettled : true)
    setNotes(entry.notes || '')
    setProofFile(entry.proofFile || null)
    setProofError(null)
    setQueueEntries((prev) => prev.filter((row) => row.queueId !== entry.queueId))
    toast.info('Entri dimuat kembali ke form utama untuk diedit')
  }

  function toggleQueueSettled(queueId) {
    setQueueEntries((prev) =>
      prev.map((row) =>
        row.queueId === queueId ? { ...row, isSettled: !row.isSettled } : row,
      ),
    )
  }

  function handleQueueProofChange(queueId, event) {
    const file = event.target.files?.[0]
    if (!file) return
    const err = validateImageFile(file)
    if (err) {
      toast.error(err)
      event.target.value = ''
      return
    }
    setQueueEntries((prev) =>
      prev.map((row) => (row.queueId === queueId ? { ...row, proofFile: file } : row)),
    )
    event.target.value = ''
  }

  function clearQueueProof(queueId) {
    setQueueEntries((prev) =>
      prev.map((row) => (row.queueId === queueId ? { ...row, proofFile: null } : row)),
    )
  }

  async function handleSubmitSingle() {
    if (items.length === 0) {
      toast.error('Tambahkan minimal satu produk sebelum menyimpan.')
      return
    }

    setSubmittingSingle(true)
    setSubmissionResult(null)
    try {
      const response = await api.post(endpoints.transactions, buildPayloadFromForm())
      const record = response?.data
      const entryType = record?.entryType === 'ORDER' ? 'ORDER' : 'TRANSACTION'

      let proofOk = true
      if (proofFile && record?.id) {
        proofOk = await uploadEntryProof({
          entryType,
          recordId: record.id,
          file: proofFile,
        })
      }

      if (entryType === 'ORDER') {
        toast.success(
          proofOk
            ? `Pesanan ${record.orderNumber} masuk antrean Pesanan`
            : `Pesanan ${record.orderNumber} dibuat, tetapi bukti gagal diunggah`,
        )
        setSubmissionResult({
          transactions: [],
          orders: [record],
        })
      } else {
        toast.success(
          proofOk
            ? `Transaksi ${record.transactionNumber} disimpan ke Transaksi`
            : `Transaksi ${record.transactionNumber} disimpan, tetapi bukti gagal diunggah`,
        )
        setSubmissionResult({
          transactions: [record],
          orders: [],
        })
      }

      resetCurrentForm()
    } catch (error) {
      toast.error(error.message || 'Gagal menyimpan data.')
    } finally {
      setSubmittingSingle(false)
    }
  }

  async function handleSubmitBatch() {
    if (queueEntries.length === 0) return

    const invalid = queueEntries.find((entry) => !entry.items || entry.items.length === 0)
    if (invalid) {
      toast.error(
        `Entri "${invalid.customerName || invalid.notes || 'tanpa nama'}" belum memiliki item produk. Klik Edit untuk melengkapinya.`,
      )
      return
    }

    setSubmittingBatch(true)
    setSubmissionResult(null)
    try {
      const payload = {
        entries: queueEntries.map((entry) => ({
          items: entry.items.map((item) => ({
            productId: item.productId,
            quantity: Number(item.quantity),
          })),
          paymentMethod: entry.paymentMethod,
          notes: entry.notes?.trim() || null,
          customerName: entry.customerName?.trim() || null,
          customerPhone: entry.customerPhone?.trim() || null,
          fulfillmentType: entry.fulfillmentType || 'PICKUP',
          address:
            entry.fulfillmentType === 'DELIVERY' ? entry.address?.trim() || null : null,
          includeDeliveryFee:
            entry.fulfillmentType === 'DELIVERY' ? Boolean(entry.includeDeliveryFee) : false,
          isSettled: Boolean(entry.isSettled),
        })),
      }

      const response = await api.post(endpoints.transactionsBatch, payload)
      const data = response?.data ?? {}
      const results = Array.isArray(data.entries) ? data.entries : []

      let failedProofCount = 0
      for (const resEntry of results) {
        const queuedRow = queueEntries[resEntry.index]
        if (queuedRow?.proofFile && resEntry.record?.id) {
          const ok = await uploadEntryProof({
            entryType: resEntry.entryType,
            recordId: resEntry.record.id,
            file: queuedRow.proofFile,
          })
          if (!ok) failedProofCount += 1
        }
      }

      const txList = data.transactions ?? []
      const ordList = data.orders ?? []
      setSubmissionResult({ transactions: txList, orders: ordList })
      setQueueEntries([])

      if (failedProofCount > 0) {
        toast.warning(
          `${results.length} data tersimpan, namun ${failedProofCount} lampiran bukti gagal diunggah.`,
        )
      } else {
        toast.success(
          `${results.length} data berhasil disimpan (${txList.length} Transaksi · ${ordList.length} Pesanan).`,
        )
      }
    } catch (error) {
      toast.error(error.message || 'Gagal menyimpan antrean batch.')
    } finally {
      setSubmittingBatch(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transaksi Baru"
        description="Catat 1 transaksi langsung atau antrekan banyak catatan sekaligus lewat ketik cepat maupun foto catatan."
      />

      {submissionResult && (
        <Alert variant="success">
          <AlertTitle>Data berhasil dicatat</AlertTitle>
          <AlertDescription className="space-y-2 pt-1">
            {submissionResult.transactions.length > 0 && (
              <div>
                <p className="font-medium text-emerald-900">
                  Masuk ke Transaksi ({submissionResult.transactions.length} lunas & selesai —
                  tidak muncul di Pesanan):
                </p>
                <div className="mt-1 flex flex-wrap gap-2">
                  {submissionResult.transactions.map((trx) => (
                    <Link
                      key={trx.id}
                      to={`/dashboard/transaksi/${trx.id}`}
                      className="rounded border border-emerald-300 bg-white px-2.5 py-1 font-mono text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                    >
                      {trx.transactionNumber} ({formatRupiah(trx.totalAmount)})
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {submissionResult.orders.length > 0 && (
              <div>
                <p className="font-medium text-emerald-900">
                  Masuk ke Pesanan ({submissionResult.orders.length} belum lunas / dalam
                  proses):
                </p>
                <div className="mt-1 flex flex-wrap gap-2">
                  {submissionResult.orders.map((ord) => (
                    <Link
                      key={ord.id}
                      to={`/dashboard/pesanan/${ord.id}`}
                      className="rounded border border-amber-300 bg-white px-2.5 py-1 font-mono text-xs font-semibold text-amber-800 hover:bg-amber-50"
                    >
                      {ord.orderNumber} ({formatRupiah(ord.totalAmount)})
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </AlertDescription>
        </Alert>
      )}

      {/* Bagian 1: Ketik Cepat & Foto Catatan AI */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-brand-600" aria-hidden="true" />
            Input Otomatis: Ketik Cepat &amp; Foto Catatan
          </CardTitle>
          <CardDescription>
            Ketik kalimat biasa untuk auto-fill form, ketik banyak baris untuk antrean
            batch, atau foto catatan tulis tangan agar dibaca otomatis oleh Vision AI.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="quick-text">Ketik Cepat (1 baris auto-fill, multi-baris masuk antrean)</Label>
              <Textarea
                id="quick-text"
                rows={4}
                value={quickText}
                onChange={(event) => handleQuickTextChange(event.target.value)}
                placeholder={'Contoh: "Pak rohman beli galon 6 liter"\nAtau banyak baris sekaligus (1 baris = 1 pelanggan)'}
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-500">Contoh cepat:</span>
              {QUICK_EXAMPLES.map((sample, idx) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => handleQuickTextChange(sample)}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-left text-slate-600 transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                >
                  {idx === 0
                    ? 'Pak rohman beli galon 6 liter'
                    : idx === 1
                      ? 'Antar + Belum Lunas'
                      : 'Multi-baris (2 data)'}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleQuickTextToQueue}
                disabled={!quickText.trim()}
              >
                <ListPlus className="size-4" aria-hidden="true" />
                Masukkan ke Antrean Batch
              </Button>
              {quickText && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setQuickText('')}
                >
                  Kosongkan teks
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900">
                Scan Foto Catatan Transaksi
              </p>
              <p className="text-xs text-slate-500">
                Foto buku catatan atau nota kas: Vision AI akan mengekstrak nama,
                produk, jumlah, dan status lunas menjadi 1 atau banyak entri sekaligus.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={() => startCamera()}
                disabled={scanningNote}
              >
                <Camera className="size-4" aria-hidden="true" />
                Buka Kamera
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => notePhotoInputRef.current?.click()}
                disabled={scanningNote}
              >
                <Upload className="size-4" aria-hidden="true" />
                Pilih Foto Catatan
              </Button>
              {scanPhotoFile && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={scanningNote}
                  onClick={() => scanNotePhotoFile(scanPhotoFile)}
                >
                  Baca Ulang Foto
                </Button>
              )}
              <input
                ref={notePhotoInputRef}
                type="file"
                accept={ACCEPTED_PAYMENT_PROOF_TYPES.join(',')}
                onChange={handleNotePhotoSelected}
                className="sr-only"
              />
            </div>

            {scanningNote && (
              <p className="text-xs font-medium text-brand-700">
                Sedang membaca catatan transaksi dengan Vision AI…
              </p>
            )}

            {scanPhotoPreview && (
              <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-2.5">
                <img
                  src={scanPhotoPreview}
                  alt="Pratinjau foto catatan transaksi"
                  className="h-20 w-24 shrink-0 rounded object-cover"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-slate-700">
                      {scanPhotoFile?.name || 'Foto catatan'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (scanPhotoPreview) URL.revokeObjectURL(scanPhotoPreview)
                        setScanPhotoPreview(null)
                        setScanPhotoFile(null)
                        setScanTranscript('')
                      }}
                      className="text-slate-400 hover:text-slate-700"
                      aria-label="Hapus pratinjau foto catatan"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                  {scanTranscript && (
                    <p className="line-clamp-3 whitespace-pre-line text-[11px] text-slate-500">
                      Terbaca: {scanTranscript}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Bagian 2: Form Entri (Bisa Simpan 1 Data Langsung ATAU + Antrean) */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Item Produk</CardTitle>
              <CardDescription>
                Tambahkan satu atau beberapa produk, atau gunakan Ketik Cepat di atas agar
                terisi otomatis.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <AsyncBoundary
                loading={products.loading}
                error={products.error}
                onRetry={products.reload}
                loadingRows={2}
              >
                <div className="grid gap-3 sm:grid-cols-[1fr_110px_auto] sm:items-end">
                  <div className="space-y-2">
                    <Label htmlFor="product">Produk</Label>
                    <Select
                      value={selectedProductId}
                      onValueChange={setSelectedProductId}
                    >
                      <SelectTrigger id="product">
                        <SelectValue placeholder="Pilih produk" />
                      </SelectTrigger>
                      <SelectContent>
                        {productList.map((product) => (
                          <SelectItem key={product.id} value={product.id}>
                            {product.name} — {formatRupiah(product.price)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="quantity">Kuantitas</Label>
                    <Input
                      id="quantity"
                      type="number"
                      min={1}
                      max={9999}
                      value={quantity}
                      onChange={(event) =>
                        setQuantity(Math.max(1, Number(event.target.value) || 1))
                      }
                    />
                  </div>

                  <Button type="button" onClick={addItem}>
                    <Plus aria-hidden="true" />
                    Tambah
                  </Button>
                </div>
              </AsyncBoundary>

              {items.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center">
                  <ShoppingCart className="size-6 text-slate-300" aria-hidden="true" />
                  <p className="text-sm text-slate-500">
                    Belum ada item. Ketik di Ketik Cepat atau tambahkan produk di atas.
                  </p>
                </div>
              ) : (
                <Table>
                  <TableBody>
                    {items.map((item) => (
                      <TableRow key={item.productId}>
                        <TableCell>
                          <p className="font-medium text-slate-900">{item.name}</p>
                          <p className="text-xs text-slate-500">
                            {formatRupiah(item.price)} / item
                          </p>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="size-8"
                              aria-label={`Kurangi jumlah ${item.name}`}
                              onClick={() =>
                                updateItemQuantity(item.productId, item.quantity - 1)
                              }
                            >
                              <Minus aria-hidden="true" />
                            </Button>
                            <span className="w-8 text-center font-medium tabular-nums">
                              {item.quantity}
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="size-8"
                              aria-label={`Tambah jumlah ${item.name}`}
                              onClick={() =>
                                updateItemQuantity(item.productId, item.quantity + 1)
                              }
                            >
                              <Plus aria-hidden="true" />
                            </Button>
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-semibold text-slate-900">
                          {formatRupiah(item.price * item.quantity)}
                        </TableCell>
                        <TableCell className="w-10 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="text-slate-400 hover:text-red-600"
                            aria-label={`Hapus ${item.name}`}
                            onClick={() => removeItem(item.productId)}
                          >
                            <Trash2 aria-hidden="true" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Data Pelanggan &amp; Penerimaan (Opsional)</CardTitle>
              <CardDescription>
                Lengkapi bila perlu seperti pada pesanan. Semua kolom ini bersifat opsional.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="customer-name">Nama pelanggan (opsional)</Label>
                  <Input
                    id="customer-name"
                    value={customerName}
                    onChange={(event) => setCustomerName(event.target.value)}
                    placeholder="Contoh: Pak Rohman"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="customer-phone">No. HP / WhatsApp (opsional)</Label>
                  <Input
                    id="customer-phone"
                    value={customerPhone}
                    onChange={(event) => setCustomerPhone(event.target.value)}
                    placeholder="Contoh: 081234567890"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label>Cara Penerimaan</Label>
                <div className="grid gap-3 sm:grid-cols-2">
                  {FULFILLMENT_TYPES.map((option) => (
                    <label
                      key={option.value}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-sm font-medium transition-colors ${
                        fulfillmentType === option.value
                          ? 'border-brand-600 bg-brand-50 text-brand-700'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="fulfillmentType"
                        value={option.value}
                        checked={fulfillmentType === option.value}
                        onChange={() => setFulfillmentType(option.value)}
                        className="accent-brand-600"
                      />
                      {option.label}
                    </label>
                  ))}
                </div>
              </div>

              {fulfillmentType === 'DELIVERY' && (
                <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
                  <div className="space-y-2">
                    <Label htmlFor="customer-address">Alamat pengantaran (opsional)</Label>
                    <Textarea
                      id="customer-address"
                      rows={2}
                      value={address}
                      onChange={(event) => setAddress(event.target.value)}
                      placeholder="Contoh: Jl. Melati No. 5"
                    />
                  </div>
                  {deliveryFeeAmount > 0 && (
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={includeDeliveryFee}
                        onChange={(event) => setIncludeDeliveryFee(event.target.checked)}
                        className="accent-brand-600"
                      />
                      Tambahkan ongkos kirim standar ({formatRupiah(deliveryFeeAmount)})
                    </label>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Pembayaran, Status &amp; Bukti</CardTitle>
              <CardDescription>
                Tentukan apakah sudah lunas &amp; selesai atau masuk antrean pesanan terlebih dahulu.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label>Status Lunas &amp; Selesai</Label>
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 transition-colors ${
                    isSettled
                      ? 'border-emerald-300 bg-emerald-50/70'
                      : 'border-amber-300 bg-amber-50/70'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isSettled}
                    onChange={(event) => setIsSettled(event.target.checked)}
                    className="mt-1 size-4 accent-emerald-600"
                  />
                  <div className="space-y-0.5 text-sm">
                    <p className="font-semibold text-slate-900">
                      {isSettled
                        ? 'Sudah Lunas & Selesai'
                        : 'Belum Lunas / Masih Diproses'}
                    </p>
                    <p className="text-xs text-slate-600">
                      {isSettled
                        ? 'Otomatis masuk ke daftar Transaksi dan tidak muncul di antrean Pesanan.'
                        : 'Masuk ke menu Pesanan (ORD-...) sampai dibayar dan diselesaikan petugas.'}
                    </p>
                  </div>
                </label>
              </div>

              <div className="space-y-2">
                <Label>Metode Pembayaran</Label>
                <div className="grid gap-3 sm:grid-cols-2">
                  {PAYMENT_METHODS.map((method) => (
                    <label
                      key={method.value}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-sm font-medium transition-colors ${
                        paymentMethod === method.value
                          ? 'border-brand-600 bg-brand-50 text-brand-700'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        value={method.value}
                        checked={paymentMethod === method.value}
                        onChange={() => setPaymentMethod(method.value)}
                        className="accent-brand-600"
                      />
                      {method.label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="proof">Bukti Pembayaran / Foto Nota (opsional)</Label>
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => proofInputRef.current?.click()}
                  >
                    <FileImage className="size-4" aria-hidden="true" />
                    {proofFile ? 'Ganti berkas' : 'Pilih berkas bukti'}
                  </Button>
                  {proofFile ? (
                    <span className="inline-flex items-center gap-1.5 text-sm text-slate-700">
                      {proofFile.name}
                      <button
                        type="button"
                        onClick={() => {
                          setProofFile(null)
                          if (proofInputRef.current) proofInputRef.current.value = ''
                        }}
                        className="text-slate-400 hover:text-red-600"
                        aria-label="Hapus bukti"
                      >
                        <X className="size-4" />
                      </button>
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">
                      JPEG, PNG, atau WebP (maks. 5 MB)
                    </span>
                  )}
                  <input
                    id="proof"
                    ref={proofInputRef}
                    type="file"
                    accept={ACCEPTED_PAYMENT_PROOF_TYPES.join(',')}
                    onChange={handleProofChange}
                    className="sr-only"
                  />
                </div>
                {proofError && <p className="text-xs text-red-600">{proofError}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="notes">Catatan (opsional)</Label>
                <Textarea
                  id="notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Contoh: pesanan untuk acara kantor atau titip galon"
                />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Ringkasan & Aksi */}
        <div className="space-y-6">
          <Card className="sticky top-20">
            <CardHeader>
              <CardTitle>Ringkasan Entri</CardTitle>
              <CardDescription>
                Harga produk &amp; total final dihitung ulang secara aman oleh server.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {items.length === 0 ? (
                <p className="text-sm text-slate-400">Belum ada item dipilih.</p>
              ) : (
                <div className="space-y-2 border-b border-slate-100 pb-4 text-sm">
                  {items.map((item) => (
                    <div
                      key={item.productId}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="truncate text-slate-600">
                        {item.name} × {item.quantity}
                      </span>
                      <span className="font-medium text-slate-900">
                        {formatRupiah(item.price * item.quantity)}
                      </span>
                    </div>
                  ))}
                  {activeDeliveryFee > 0 && (
                    <div className="flex items-center justify-between gap-2 text-slate-600">
                      <span>Ongkos kirim</span>
                      <span className="font-medium text-slate-900">
                        {formatRupiah(activeDeliveryFee)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1.5 text-xs text-slate-600">
                <div className="flex items-center justify-between">
                  <span>Pelanggan</span>
                  <span className="font-medium text-slate-900">
                    {customerName.trim() || 'Umum / Tanpa nama'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Penerimaan</span>
                  <span className="font-medium text-slate-900">
                    {fulfillmentType === 'DELIVERY' ? 'Diantar' : 'Ambil di depot'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Tujuan pencatatan</span>
                  <Badge variant={isSettled ? 'success' : 'warning'}>
                    {isSettled ? 'Transaksi (Lunas)' : 'Pesanan (Belum Lunas)'}
                  </Badge>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                <span className="font-semibold text-slate-900">Total</span>
                <span className="text-2xl font-extrabold text-brand-600">
                  {formatRupiah(totalPreview)}
                </span>
              </div>

              <div className="space-y-2">
                <Button
                  type="button"
                  className="w-full"
                  loading={submittingSingle}
                  disabled={items.length === 0 || submittingBatch}
                  onClick={handleSubmitSingle}
                >
                  {isSettled ? 'Simpan 1 Transaksi' : 'Simpan ke Pesanan'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={items.length === 0 || submittingSingle || submittingBatch}
                  onClick={handleAddCurrentToQueue}
                >
                  <ListPlus className="size-4" aria-hidden="true" />
                  Tambah ke Antrean Batch ({queueEntries.length})
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Bagian 3: Antrean Batch Multi-Data */}
      {queueEntries.length > 0 && (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>
                Antrean Kirim Batch ({batchSummary.totalCount} Data)
              </CardTitle>
              <CardDescription>
                {batchSummary.transactionCount} masuk ke Transaksi (lunas &amp; selesai) ·{' '}
                {batchSummary.orderCount} masuk ke Pesanan (belum lunas). Anda bisa ubah
                status lunas atau lampirkan bukti tiap baris sebelum submit.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={submittingBatch}
                onClick={() => setQueueEntries([])}
              >
                Kosongkan Antrean
              </Button>
              <Button
                type="button"
                size="sm"
                loading={submittingBatch}
                disabled={submittingSingle || batchSummary.emptyItemsCount > 0}
                onClick={handleSubmitBatch}
              >
                Simpan Semua ({batchSummary.totalCount} Data ·{' '}
                {formatRupiah(batchSummary.totalAmount)})
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-3">
            {queueEntries.map((entry, idx) => {
              const rowTotal = computeEntryPreviewTotal(entry, deliveryFeeAmount)
              const hasItems = entry.items && entry.items.length > 0
              return (
                <div
                  key={entry.queueId}
                  className={`flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
                    hasItems
                      ? 'border-slate-200 bg-white'
                      : 'border-red-300 bg-red-50/40'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-400">
                        #{idx + 1}
                      </span>
                      <p className="text-sm font-semibold text-slate-900">
                        {entry.customerName || 'Pelanggan umum'}
                      </p>
                      {entry.customerPhone && (
                        <span className="text-xs text-slate-500">
                          ({entry.customerPhone})
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleQueueSettled(entry.queueId)}
                        title="Klik untuk mengganti status Lunas & Selesai"
                      >
                        <Badge variant={entry.isSettled ? 'success' : 'warning'}>
                          {entry.isSettled
                            ? 'Lunas & Selesai → Transaksi'
                            : 'Belum Lunas → Pesanan'}
                        </Badge>
                      </button>
                      <Badge variant="outline">
                        {entry.paymentMethod === 'NON_TUNAI' ? 'Non-Tunai' : 'Tunai'}
                      </Badge>
                      <Badge variant="outline">
                        {entry.fulfillmentType === 'DELIVERY'
                          ? `Diantar${entry.address ? `: ${entry.address}` : ''}`
                          : 'Ambil di depot'}
                      </Badge>
                    </div>

                    {hasItems ? (
                      <p className="text-sm text-slate-700">
                        {entry.items
                          .map((item) => `${item.quantity}× ${item.name}`)
                          .join(', ')}
                        {entry.fulfillmentType === 'DELIVERY' &&
                        entry.includeDeliveryFee &&
                        deliveryFeeAmount > 0
                          ? ` + Ongkir (${formatRupiah(deliveryFeeAmount)})`
                          : ''}
                      </p>
                    ) : (
                      <p className="text-xs font-semibold text-red-600">
                        Produk belum teridentifikasi — klik Edit untuk memilih produk.
                      </p>
                    )}

                    {entry.notes && (
                      <p className="truncate text-xs text-slate-500">
                        Catatan: {entry.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <span className="mr-2 font-semibold text-slate-900 tabular-nums">
                      {formatRupiah(rowTotal)}
                    </span>

                    <label className="cursor-pointer">
                      <span className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
                        <FileImage className="size-3.5" aria-hidden="true" />
                        {entry.proofFile ? 'Bukti siap' : '+ Bukti'}
                      </span>
                      <input
                        type="file"
                        accept={ACCEPTED_PAYMENT_PROOF_TYPES.join(',')}
                        onChange={(event) => handleQueueProofChange(entry.queueId, event)}
                        className="sr-only"
                      />
                    </label>
                    {entry.proofFile && (
                      <button
                        type="button"
                        onClick={() => clearQueueProof(entry.queueId)}
                        className="text-xs text-red-600 hover:underline"
                      >
                        Hapus bukti
                      </button>
                    )}

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleLoadQueueEntryToForm(entry)}
                    >
                      Edit
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="text-slate-400 hover:text-red-600"
                      aria-label="Hapus entri dari antrean"
                      onClick={() =>
                        setQueueEntries((prev) =>
                          prev.filter((row) => row.queueId !== entry.queueId),
                        )
                      }
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              )
            })}
          </CardContent>
        </Card>
      )}

      {/* Dialog Kamera Live */}
      <Dialog
        open={cameraOpen}
        onOpenChange={(open) => {
          if (!open) stopCamera()
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Foto Catatan Transaksi</DialogTitle>
            <DialogDescription>
              Arahkan kamera ke catatan kertas/buku kas dengan pencahayaan cukup agar tulisan
              terbaca jelas oleh Vision AI.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-black">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="aspect-[4/3] w-full object-cover"
              />
            </div>
            {cameraError && <p className="text-xs text-red-600">{cameraError}</p>}
            <div className="flex flex-wrap justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  startCamera(facingMode === 'environment' ? 'user' : 'environment')
                }
              >
                <SwitchCamera className="size-4" aria-hidden="true" />
                Ganti Kamera
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={stopCamera}>
                  Tutup
                </Button>
                <Button type="button" size="sm" onClick={handleCaptureNotePhoto}>
                  <Camera className="size-4" aria-hidden="true" />
                  Jepret &amp; Baca Catatan
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
