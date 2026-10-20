import 'dotenv/config'

import { env } from '../src/config/env.js'
import { createInternalUser } from '../src/lib/auth-config.js'
import { prisma } from '../src/lib/prisma.js'
import { addDaysToKey, jakartaDateKey } from '../src/lib/datetime.js'

function createRandom(seed) {
  let value = seed
  return function next() {
    value = (value * 1103515245 + 12345) % 2147483648
    return value / 2147483648
  }
}

function transactionNumber(dateKey, index) {
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase()
  return `TRX-${dateKey.replace(/-/g, '')}-${String(index).padStart(2, '0')}${suffix}`
}

const demoProducts = [
  { name: 'Galon 19 Liter', description: 'Galon air minum isi ulang (data contoh).', price: 6000 },
  { name: 'Galon 6 Liter', description: 'Galon air minum ukuran kecil (data contoh).', price: 4000 },
  { name: 'Dispenser', description: 'Dispenser untuk galon 19 liter (data contoh).', price: 350000 },
  { name: 'Air Kemasan', description: 'Air minum kemasan (data contoh).', price: 10000 },
]

const demoFaqs = [
  {
    question: 'Apakah depot melayani pembelian dalam jumlah besar?',
    answer:
      'Ya, pembelian dalam jumlah besar dapat ditanyakan langsung kepada petugas depot. Harga mengikuti ketentuan internal depot.',
    isPublished: true,
    sortOrder: 1,
  },
  {
    question: 'Metode pembayaran apa saja yang diterima?',
    answer:
      'Depot menerima pembayaran tunai dan non-tunai. Untuk pembayaran non-tunai, bukti transfer dapat diunggah pada transaksi terkait.',
    isPublished: true,
    sortOrder: 2,
  },
  {
    question: 'Apakah tersedia layanan antar?',
    answer:
      'Informasi layanan antar belum dipublikasikan. Silakan hubungi depot untuk memastikan ketersediaan layanan.',
    isPublished: true,
    sortOrder: 3,
  },
  {
    question: 'Berapa jam operasional depot?',
    answer: 'Jam operasional belum ditentukan dan akan diperbarui oleh pemilik depot.',
    isPublished: false,
    sortOrder: 4,
  },
]

async function ensureUser({ name, email, username, password, role }) {
  const existing = await prisma.user.findUnique({ where: { email } })

  if (existing) {
    await prisma.user.update({
      where: { email },
      data: { name, username, role, isActive: true },
    })
    return existing
  }

  await createInternalUser({ name, email, username, password, role })
  return prisma.user.findUnique({ where: { email } })
}

async function seedDemoData(ownerId, staffId) {
  const productCount = await prisma.product.count()

  if (productCount === 0) {
    await prisma.product.createMany({ data: demoProducts })
    await prisma.product.create({
      data: {
        name: 'Galon 19 Liter (Nonaktif)',
        description: 'Contoh produk nonaktif.',
        price: 6000,
        isActive: false,
      },
    })
  }

  if ((await prisma.faq.count()) === 0) {
    await prisma.faq.createMany({ data: demoFaqs })
  }

  const existingTransactions = await prisma.transaction.count()
  if (existingTransactions > 0) return

  const products = await prisma.product.findMany({
    where: { isActive: true },
    select: { id: true, name: true, price: true },
  })

  if (products.length === 0) return

  const random = createRandom(20260118)
  const todayKey = jakartaDateKey()
  let counter = 0

  for (let dayOffset = 29; dayOffset >= 0; dayOffset -= 1) {
    const dateKey = addDaysToKey(todayKey, -dayOffset)
    const dailyCount = 2 + Math.floor(random() * 3)

    for (let index = 0; index < dailyCount; index += 1) {
      counter += 1

      const cashierId = random() > 0.4 ? staffId : ownerId
      const hour = 8 + Math.floor(random() * 10)
      const minute = Math.floor(random() * 60)
      const transactionAt = new Date(`${dateKey}T00:00:00.000Z`)
      transactionAt.setUTCHours(hour, minute, 0, 0)

      const chosen = new Map()
      const itemCount = 1 + Math.floor(random() * 2)

      for (let itemIndex = 0; itemIndex < itemCount; itemIndex += 1) {
        const product = products[Math.floor(random() * products.length)]
        const quantity = 1 + Math.floor(random() * 3)
        const existing = chosen.get(product.id)

        chosen.set(product.id, {
          productId: product.id,
          productNameSnapshot: product.name,
          unitPriceSnapshot: product.price,
          quantity: existing ? existing.quantity + quantity : quantity,
          subtotal: 0,
        })
      }

      const items = [...chosen.values()].map((row) => ({
        ...row,
        subtotal: row.unitPriceSnapshot * row.quantity,
      }))

      const totalAmount = items.reduce((sum, row) => sum + row.subtotal, 0)
      const paymentMethod = random() > 0.45 ? 'NON_TUNAI' : 'TUNAI'
      const isCancelled = random() > 0.94

      await prisma.transaction.create({
        data: {
          transactionNumber: transactionNumber(dateKey, counter),
          transactionAt,
          cashierId,
          paymentMethod,
          status: isCancelled ? 'DIBATALKAN' : 'SELESAI',
          totalAmount,
          cancelledAt: isCancelled ? transactionAt : null,
          cancelledById: isCancelled ? ownerId : null,
          cancelReason: isCancelled ? 'Pembatalan oleh pelanggan (data contoh).' : null,
          items: { create: items },
          proof:
            paymentMethod === 'NON_TUNAI' && !isCancelled
              ? {
                  create: {
                    storageKey: 'contoh-bukti-tidak-tersedia',
                    originalFileName: 'contoh.png',
                    mimeType: 'image/png',
                    fileSize: 0,
                    uploadedById: cashierId,
                    uploadedAt: transactionAt,
                    verificationStatus: random() > 0.5 ? 'UNVERIFIED' : 'VERIFIED',
                  },
                }
              : undefined,
        },
      })
    }
  }
}

async function seedDemoOrders() {
  if ((await prisma.order.count()) > 0) return

  const products = await prisma.product.findMany({
    where: { isActive: true },
    orderBy: { createdAt: 'asc' },
    take: 2,
  })

  if (products.length === 0) return

  const dateKey = jakartaDateKey()

  const demos = [
    {
      name: 'Dewi Lestari',
      phone: '6281211112222',
      fulfillmentType: 'DELIVERY',
      address: 'Jl. Pasteur No. 88, Bandung',
      paymentMethod: 'NON_TUNAI',
      notes: 'Titip ke satpam jika tidak ada orang (data contoh).',
      items: [{ product: products[0], quantity: 2 }],
    },
    {
      name: 'Budi Santoso',
      phone: '6281298765432',
      fulfillmentType: 'PICKUP',
      address: null,
      paymentMethod: 'TUNAI',
      notes: 'Ambil sore hari (data contoh).',
      items: [{ product: products[0], quantity: 1 }],
    },
  ]

  const customers = []

  for (const [index, demo] of demos.entries()) {
    const customer = await prisma.customer.upsert({
      where: { phone: demo.phone },
      update: {},
      create: { phone: demo.phone, name: demo.name, address: demo.address },
    })

    customers.push(customer)

    const items = demo.items.map((row) => ({
      productId: row.product.id,
      productNameSnapshot: row.product.name,
      unitPriceSnapshot: row.product.price,
      quantity: row.quantity,
      subtotal: row.product.price * row.quantity,
    }))

    const subtotal = items.reduce((sum, item) => sum + item.subtotal, 0)
    const deliveryFee = demo.fulfillmentType === 'DELIVERY' ? 5000 : 0

    await prisma.order.create({
      data: {
        orderNumber: `ORD-${dateKey.replace(/-/g, '')}-D${index + 1}`,
        source: 'WEB',
        status: 'BARU',
        fulfillmentType: demo.fulfillmentType,
        customerId: customer.id,
        customerName: demo.name,
        customerPhone: demo.phone,
        address: demo.address,
        paymentMethod: demo.paymentMethod,
        subtotal,
        deliveryFee,
        totalAmount: subtotal + deliveryFee,
        notes: demo.notes,
        items: { create: items },
        events: {
          create: {
            status: 'BARU',
            note: 'Pesanan contoh dibuat saat seed',
            actorType: 'SYSTEM',
          },
        },
      },
    })
  }

  if ((await prisma.subscription.count()) === 0 && customers[0]) {
    await prisma.subscription.create({
      data: {
        customerId: customers[0].id,
        productId: products[0].id,
        quantity: 2,
        intervalDays: 7,
        nextRunAt: new Date(Date.now() + 7 * 86400000),
        address: customers[0].address,
        fulfillmentType: 'DELIVERY',
        notes: 'Langganan contoh (data contoh).',
      },
    })
  }
}

async function main() {
  await prisma.depotProfile.upsert({
    where: { id: 'depot' },
    update: {},
    create: {
      id: 'depot',
      name: 'Depot Air Minum Tirta Mandiri',
      isPublishedOnWebsite: true,
    },
  })

  const owner = await ensureUser({
    name: env.SEED_OWNER_NAME,
    email: env.SEED_OWNER_EMAIL,
    username: env.SEED_OWNER_USERNAME,
    password: env.SEED_OWNER_PASSWORD,
    role: 'OWNER',
  })

  const staff = await ensureUser({
    name: env.SEED_STAFF_NAME,
    email: env.SEED_STAFF_EMAIL,
    username: env.SEED_STAFF_USERNAME,
    password: env.SEED_STAFF_PASSWORD,
    role: 'STAFF',
  })

  if (env.SEED_DEMO_DATA) {
    await seedDemoData(owner.id, staff.id)
    await seedDemoOrders()
  }

  console.log('Seed selesai.')
  console.log(`Pemilik depot: ${env.SEED_OWNER_EMAIL}`)
  console.log(`Petugas kasir: ${env.SEED_STAFF_EMAIL}`)
}

main()
  .catch((error) => {
    console.error('Seed gagal:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })