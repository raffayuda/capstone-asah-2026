import { prisma } from './prisma.js'
import { isClassifierConfigured } from './ai/classifier.js'

const INTENT_METADATA = {
  pemesanan: {
    label: 'Pemesanan',
    description: 'Pelanggan ingin memesan isi ulang / galon baru',
    color: 'emerald',
    routingAction: 'Buat Draf Pesanan Otomatis',
  },
  harga_produk: {
    label: 'Tanya Harga',
    description: 'Menanyakan daftar harga & jenis layanan',
    color: 'sky',
    routingAction: 'Dijawab via Katalog Resmi Database',
  },
  jam_operasional: {
    label: 'Jam Buka',
    description: 'Menanyakan jadwal buka/tutup depot',
    color: 'amber',
    routingAction: 'Dijawab via Profil Operasional Depot',
  },
  keluhan: {
    label: 'Keluhan Pelanggan',
    description: 'Komplain kualitas air, tutup galon, atau pengantaran',
    color: 'rose',
    routingAction: 'Eskalasi Prioritas ke Petugas/Owner',
  },
  informasi_umum: {
    label: 'Informasi Umum',
    description: 'Alamat, lokasi maps, atau kontak depot',
    color: 'indigo',
    routingAction: 'Dijawab via Informasi Depot Terverifikasi',
  },
  lainnya: {
    label: 'Lainnya / Sapaan',
    description: 'Sapaan, percakapan umum, atau teks ambigu',
    color: 'slate',
    routingAction: 'Minta Klarifikasi Pelanggan',
  },
}

/**
 * 1. AI Intent Intelligence (Gen AI & Full-Stack Integration)
 * Menganalisis efektivitas model klasifikasi pesan lokal terhadap pesan masuk.
 */
export async function getAiIntentIntelligence() {
  const messages = await prisma.whatsappMessage.findMany({
    where: { direction: 'IN' },
    select: {
      id: true,
      body: true,
      classificationLabel: true,
      classificationConfidence: true,
      orderId: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 500,
  })

  const totalInbound = messages.length
  let modelCount = 0
  let confidenceSum = 0
  const intentCounts = {
    pemesanan: 0,
    harga_produk: 0,
    jam_operasional: 0,
    keluhan: 0,
    informasi_umum: 0,
    lainnya: 0,
  }

  let autoDraftOrdersCount = 0

  for (const msg of messages) {
    if (msg.orderId) autoDraftOrdersCount++

    let intent = 'lainnya'
    if (msg.classificationLabel) {
      const cleanLabel = msg.classificationLabel.replace(/^rules:/, '')
      if (cleanLabel in intentCounts) {
        intent = cleanLabel
      }
    }
    intentCounts[intent] = (intentCounts[intent] || 0) + 1

    if (msg.classificationConfidence !== null && msg.classificationConfidence !== undefined) {
      modelCount++
      confidenceSum += Number(msg.classificationConfidence)
    }
  }

  const averageConfidence =
    modelCount > 0 ? Number((confidenceSum / modelCount).toFixed(4)) : 0

  const distribution = Object.entries(intentCounts).map(([key, count]) => {
    const meta = INTENT_METADATA[key] || {
      label: key,
      description: '',
      color: 'slate',
      routingAction: 'Proses Standar',
    }
    return {
      intent: key,
      label: meta.label,
      description: meta.description,
      routingAction: meta.routingAction,
      color: meta.color,
      count,
      percentage: totalInbound > 0 ? Number(((count / totalInbound) * 100).toFixed(1)) : 0,
    }
  })

  // Urutkan dari intent terbanyak
  distribution.sort((a, b) => b.count - a.count)

  return {
    modelInfo: {
      name: 'Depot Intent Classifier',
      architecture: 'TF-IDF (1-2 gram) + Logistic Regression',
      framework: 'FastAPI (Python) via Microservice REST API',
      // Status mengikuti konfigurasi sebenarnya, bukan label statis.
      status: isClassifierConfigured() ? 'AKTIF' : 'TIDAK AKTIF',
      classifierConfigured: isClassifierConfigured(),
      totalEvaluated: totalInbound,
      modelProcessedCount: modelCount,
      hasModelData: modelCount > 0,
      averageConfidence,
      autoDraftOrdersCount,
    },
    distribution,
    recentClassifications: messages.slice(0, 8).map((m) => {
      const cleanLabel = (m.classificationLabel || 'lainnya').replace(/^rules:/, '')
      return {
        id: m.id,
        textSnippet: m.body ? (m.body.length > 50 ? `${m.body.slice(0, 50)}...` : m.body) : '(Tanpa teks)',
        intent: cleanLabel,
        label: INTENT_METADATA[cleanLabel]?.label || cleanLabel,
        color: INTENT_METADATA[cleanLabel]?.color || 'slate',
        confidence: m.classificationConfidence ? Number((m.classificationConfidence * 100).toFixed(1)) : null,
        isAutoOrder: Boolean(m.orderId),
        createdAt: m.createdAt,
      }
    }),
  }
}

/**
 * 2. Data Science Demand Forecasting (Forecasting Kebutuhan Galon Esok Hari)
 * Memenuhi checklist Side Quest Data Science: "Model prediksi permintaan / stok untuk fitur aplikasi".
 */
export async function getDemandForecasting() {
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)

  // Ambil transaksi selesai dalam 30 hari terakhir
  const transactions = await prisma.transaction.findMany({
    where: {
      status: 'SELESAI',
      transactionAt: { gte: thirtyDaysAgo },
    },
    include: {
      items: true,
    },
    orderBy: { transactionAt: 'asc' },
  })

  // Agregasi kuantitas galon per hari
  const dailyQuantities = {}
  let totalGallons30Days = 0

  for (const tx of transactions) {
    const dateKey = tx.transactionAt.toISOString().slice(0, 10)
    let gallonsInTx = 0
    for (const item of tx.items) {
      gallonsInTx += item.quantity || 1
    }
    dailyQuantities[dateKey] = (dailyQuantities[dateKey] || 0) + gallonsInTx
    totalGallons30Days += gallonsInTx
  }

  const activeDaysCount = Object.keys(dailyQuantities).length
  const dailyValues = Object.values(dailyQuantities)
  const baselineDailyAverage =
    activeDaysCount > 0 ? Math.round(totalGallons30Days / activeDaysCount) : 0

  // 7 hari aktif terakhir untuk rata-rata bergerak.
  const recentDays = dailyValues.slice(-7)
  const recentAvg =
    recentDays.length > 0
      ? Math.round(recentDays.reduce((a, b) => a + b, 0) / recentDays.length)
      : 0

  // Faktor hari esok (heuristic operasional: akhir pekan biasanya lebih ramai).
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000)
  const tomorrowDay = tomorrow.getDay() // 0 = Minggu, 6 = Sabtu
  const isWeekend = tomorrowDay === 0 || tomorrowDay === 6
  const dayFactor = isWeekend ? 1.2 : 1.02

  const hasData = recentDays.length > 0
  const estimatedTomorrow = hasData ? Math.round(recentAvg * dayFactor) : 0
  const recommendedBuffer = hasData ? Math.ceil(estimatedTomorrow * 1.15) : 0
  const estimatedWaterLiters = estimatedTomorrow * 19

  // Variabilitas harian (koefisien variasi) menggambarkan seberapa stabil data
  // 7 hari terakhir. Ini bukan metrik akurasi model, hanya indikator kestabilan.
  let variabilityPercent = null
  if (recentDays.length >= 2 && recentAvg > 0) {
    const mean = recentDays.reduce((a, b) => a + b, 0) / recentDays.length
    const variance =
      recentDays.reduce((sum, value) => sum + (value - mean) ** 2, 0) / recentDays.length
    variabilityPercent = Math.round((Math.sqrt(variance) / mean) * 100)
  }

  let confidenceLevel
  if (!hasData) {
    confidenceLevel = 'Belum ada data transaksi selesai'
  } else if (recentDays.length < 3) {
    confidenceLevel = `Rendah — hanya ${recentDays.length} hari data`
  } else if (variabilityPercent !== null && variabilityPercent <= 25) {
    confidenceLevel = 'Sedang — variasi harian rendah'
  } else {
    confidenceLevel = 'Rendah–sedang — variasi harian tinggi'
  }

  return {
    forecastDate: tomorrow.toISOString().slice(0, 10),
    isWeekendForecast: isWeekend,
    hasData,
    method: 'Rata-rata bergerak 7 hari aktif terakhir + faktor hari (akhir pekan ×1,2; hari kerja ×1,02)',
    dataPoints: recentDays.length,
    variabilityPercent,
    baselineDailyAverage,
    recentWeeklyAverage: recentAvg,
    estimatedTomorrow,
    recommendedBufferStock: recommendedBuffer,
    estimatedWaterLiters,
    confidenceLevel,
    recommendationText: !hasData
      ? 'Belum ada transaksi selesai dalam 30 hari terakhir, sehingga prediksi permintaan belum dapat dihitung.'
      : isWeekend
        ? `Permintaan akhir pekan diprediksi lebih tinggi (~20%). Siapkan minimal ${recommendedBuffer} galon terisi dan pastikan pasokan air baku minimal ${estimatedWaterLiters} Liter tersedia.`
        : `Permintaan hari kerja relatif stabil. Target persiapan harian disarankan ${recommendedBuffer} galon untuk mengantisipasi pesanan pada jam sibuk.`,
  }
}

/**
 * 3. Smart Customer Repurchase Radar (Prediksi Pelanggan Waktunya Isi Ulang)
 * Menghitung estimasi siklus konsumsi galon per nomor pelanggan untuk memicu repeat order proaktif.
 */
export async function getCustomerRepurchaseRadar() {
  // Ambil pelanggan yang memiliki riwayat pesanan
  const customers = await prisma.customer.findMany({
    include: {
      orders: {
        where: { status: { in: ['SELESAI', 'DIPROSES', 'DIKONFIRMASI'] } },
        orderBy: { createdAt: 'desc' },
        include: { items: true },
        take: 5,
      },
    },
    take: 50,
  })

  const radarList = []
  const now = Date.now()

  for (const cust of customers) {
    if (!cust.orders || cust.orders.length === 0) continue

    const lastOrder = cust.orders[0]
    const daysSinceLastOrder = Math.max(
      0,
      Math.floor((now - new Date(lastOrder.createdAt).getTime()) / (1000 * 60 * 60 * 24)),
    )

    // Hitung total galon pada pesanan terakhir
    let lastOrderGallons = 0
    for (const item of lastOrder.items) {
      lastOrderGallons += item.quantity || 1
    }
    if (lastOrderGallons === 0) lastOrderGallons = 1

    // Rata-rata konsumsi rumah tangga Indonesia: 1 galon bertahan ~3-4 hari
    // Jika pesan 2 galon, bertahan ~6-8 hari
    const estimatedLifeDays = Math.max(3, lastOrderGallons * 3.5)
    const daysRemaining = Math.round(estimatedLifeDays - daysSinceLastOrder)

    let status = 'AMAN'
    let statusLabel = 'Stok Pelanggan Aman'
    let urgencyTone = 'emerald'

    if (daysRemaining <= 0) {
      status = 'SUDAH_WAKTUNYA'
      statusLabel = `Habis (~${Math.abs(daysRemaining)} hari lalu)`
      urgencyTone = 'rose'
    } else if (daysRemaining <= 2) {
      status = 'MENDEKATI'
      statusLabel = `Perkiraan habis ${daysRemaining} hari lagi`
      urgencyTone = 'amber'
    }

    radarList.push({
      customerId: cust.id,
      name: cust.name || 'Pelanggan Depot',
      phone: cust.phone,
      lastOrderDate: lastOrder.createdAt.toISOString().slice(0, 10),
      lastQuantity: lastOrderGallons,
      daysSinceLastOrder,
      estimatedLifeDays,
      status,
      statusLabel,
      urgencyTone,
      suggestedMessage: `Halo Kak ${cust.name || ''}, kami dari Depot Air Tirta Mandiri. Galon isi ulang kemarin perkiraan sudah menipis, mau kami siapkan pengantaran isi ulang hari ini?`,
    })
  }

  // Urutkan: yang sudah waktunya isi ulang di paling atas
  const priorityOrder = { SUDAH_WAKTUNYA: 1, MENDEKATI: 2, AMAN: 3 }
  radarList.sort((a, b) => (priorityOrder[a.status] || 9) - (priorityOrder[b.status] || 9))

  return radarList.slice(0, 15)
}
