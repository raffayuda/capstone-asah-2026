import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import axios from 'axios'

import { env } from '../../config/env.js'
import { classifyMessage } from '../ai/classifier.js'
import { respondToMessage } from '../ai/chat.js'
import { loadKnowledgeBase, formatRupiah } from '../ai/knowledge.js'
import { ApiError } from '../errors.js'
import { analyzeAndAnnotateOrderProof } from '../orders-service.js'
import { getPrimaryWebOrigin } from '../origin.js'
import { prisma } from '../prisma.js'
import { getPublicQrisImageUrl, getQrisMerchantName, loadQrisAsset } from '../qris.js'
import { resolveStorageDir } from '../storage-path.js'
import { generateOrderNumber } from '../transactions-service.js'
import { getWhatsappConfig, sendWhatsappMessage } from './fonnte.js'
import { resolveIntent } from './intent.js'
import {
  hasPartialOrderData,
  isOrderReadyToCreate,
  mergeOrderDrafts,
  parseOrderDraft,
} from './order-parser.js'
import { buildRuleBasedReply } from './reply.js'

/**
 * Bot WhatsApp berbasis webhook Fonnte.
 *
 * Alur: pesan masuk → catat → tentukan maksud (ML + aturan kata kunci) →
 * (opsional) buat DRAF pesanan → balas dari data depot.
 *
 * Cara membalas diatur `WA_REPLY_MODE`:
 * - `rules` (default): jawaban disusun dari database, cepat & gratis, tanpa LLM.
 * - `ai`: memakai OpenRouter dengan konteks depot.
 *
 * Prinsip yang dipegang:
 * - Chat TIDAK pernah langsung membuat transaksi keuangan; paling jauh membuat
 *   draf pesanan yang harus dikonfirmasi staff.
 * - Kegagalan AI/Fonnte tidak boleh membuat webhook gagal; pesan tetap dicatat.
 */

const mediaRoot = resolveStorageDir(env.WA_MEDIA_DIR)

const FALLBACK_REPLY =
  'Terima kasih, pesan Anda sudah kami terima. Petugas depot akan segera membalas.'

const ATTACHMENT_REPLY =
  'Terima kasih, lampiran Anda sudah kami terima dan akan diperiksa petugas depot.\n' +
  'Jika ini merupakan bukti transfer pembayaran, silakan sebutkan detail pesanan Anda (jumlah galon & atas nama siapa) agar dapat segera kami cocokkan. 🙏'

const OPEN_ORDER_WINDOW_MS = 60 * 60 * 1000
const MULTI_TURN_DRAFT_WINDOW_MS = 15 * 60 * 1000

// Jendela waktu pencocokan "echo": pesan masuk yang isinya sama dengan balasan
// kita baru-baru ini dianggap sebagai pantulan pesan sendiri, bukan pesan baru.
const ECHO_WINDOW_MS = 5 * 60 * 1000
const BURST_WINDOW_MS = 60 * 1000

function normalizePhone(value) {
  const digits = String(value ?? '').replace(/\D/g, '')
  if (!digits) return ''
  // Samakan format 08xxx dan 628xxx agar perbandingan tidak gagal karena awalan.
  if (digits.startsWith('62')) return digits
  if (digits.startsWith('0')) return `62${digits.slice(1)}`
  return digits
}

function normalizeText(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

// Registry in-memory balasan yang baru dikirim. Dipakai untuk mendeteksi pantulan
// lebih cepat daripada query database (juga menutup celah waktu antara pengiriman
// dan penulisan baris OUT ke database).
const recentlySent = new Map()

function rememberSentBody(sender, body) {
  const key = `${normalizePhone(sender)}::${normalizeText(body).slice(0, 200)}`
  recentlySent.set(key, Date.now() + ECHO_WINDOW_MS)

  if (recentlySent.size > 500) {
    const now = Date.now()
    for (const [entryKey, expiry] of recentlySent) {
      if (expiry <= now) recentlySent.delete(entryKey)
    }
  }
}

function isInRecentSent(sender, body) {
  const key = `${normalizePhone(sender)}::${normalizeText(body).slice(0, 200)}`
  const expiry = recentlySent.get(key)
  if (!expiry) return false
  if (expiry <= Date.now()) {
    recentlySent.delete(key)
    return false
  }
  return true
}

/**
 * Deteksi pantulan (echo) pesan milik device sendiri.
 *
 * Fonnte/WhatsApp Web kadang melaporkan pesan yang baru kita kirim sebagai
 * pesan masuk (mis. pada chat dengan nomor sendiri). Tanpa pengaman ini bot
 * akan membalas balasannya sendiri tanpa henti.
 *
 * Perbandingan memakai teks yang dinormalkan (spasi & huruf besar-kecil), karena
 * teks yang dikembalikan bisa sedikit berbeda dari yang kita kirim.
 */
async function isEchoOfOurReply(sender, body) {
  const target = normalizeText(body)
  if (!target) return false

  if (isInRecentSent(sender, body)) return true

  const recent = await prisma.whatsappMessage.findMany({
    where: {
      sender,
      direction: 'OUT',
      createdAt: { gte: new Date(Date.now() - ECHO_WINDOW_MS) },
    },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: { body: true },
  })

  return recent.some((row) => {
    const candidate = normalizeText(row.body)
    if (!candidate) return false
    if (candidate === target) return true
    // Toleransi bila pesan pantulan hanya sebagian (mis. terpotong).
    const shortest = Math.min(candidate.length, target.length)
    return shortest >= 40 && (candidate.startsWith(target.slice(0, shortest)) || target.startsWith(candidate.slice(0, shortest)))
  })
}

function isOwnNumber(sender) {
  const device = normalizePhone(env.WA_DEVICE)
  if (!device) return false
  return normalizePhone(sender) === device
}

function isFonnteEcho(body) {
  if (!body) return false
  return /sent via fonnte\.com/i.test(body)
}

/** Batas balasan per nomor per menit, jaring pengaman terakhir anti-loop. */
async function isReplyBurstExceeded(sender) {
  const count = await prisma.whatsappMessage.count({
    where: {
      sender,
      direction: 'OUT',
      createdAt: { gte: new Date(Date.now() - BURST_WINDOW_MS) },
    },
  })

  return count >= env.WA_MAX_REPLIES_PER_MINUTE
}

export function whatsappMediaPath(storageKey) {
  const resolved = path.resolve(mediaRoot, storageKey)
  if (!resolved.startsWith(mediaRoot)) {
    throw ApiError.badRequest('Lokasi berkas tidak valid.')
  }
  return resolved
}

/** Kunci deduplikasi agar percobaan ulang webhook tidak menghasilkan balasan ganda. */
export function buildDedupeKey(payload) {
  const parts = [payload?.device, payload?.sender, payload?.timestamp, payload?.message].filter(
    (part) => part !== undefined && part !== null && String(part).trim() !== '',
  )

  if (parts.length < 3) return null

  return crypto.createHash('sha256').update(parts.join('|')).digest('hex')
}

async function loadHistory(sender, limit) {
  if (!limit) return []

  const rows = await prisma.whatsappMessage.findMany({
    where: { sender, body: { not: null } },
    orderBy: { createdAt: 'desc' },
    take: limit,
    select: { direction: true, body: true },
  })

  return rows
    .reverse()
    .map((row) => ({
      role: row.direction === 'IN' ? 'user' : 'assistant',
      content: row.body,
    }))
}

const HANDOVER_WINDOW_MS = 30 * 60 * 1000 // 30 menit cooldown setelah admin manusia membalas
const proofStorageRoot = resolveStorageDir(env.PROOF_STORAGE_DIR)

async function isHumanAdminHandling(sender) {
  const phone = normalizePhone(sender)
  const recentHumanOut = await prisma.whatsappMessage.findFirst({
    where: {
      sender: { in: [sender, phone] },
      direction: 'OUT',
      classificationLabel: { not: 'BOT' },
      createdAt: { gte: new Date(Date.now() - HANDOVER_WINDOW_MS) },
    },
    orderBy: { createdAt: 'desc' },
  })
  return Boolean(recentHumanOut)
}

async function findOpenOrder(sender) {
  const phone = normalizePhone(sender)
  return prisma.order.findFirst({
    where: {
      OR: [
        { customerPhone: { in: [sender, phone] } },
        { messages: { some: { sender: { in: [sender, phone] } } } },
      ],
      source: 'WHATSAPP',
      status: { in: ['BARU', 'DIKONFIRMASI', 'DIPROSES'] },
      createdAt: { gte: new Date(Date.now() - OPEN_ORDER_WINDOW_MS) },
    },
    orderBy: { createdAt: 'desc' },
    include: { items: true },
  })
}

function isWhatsappOrderEditable(existing, message) {
  if (!existing) return false
  const isComplete =
    (existing.items?.length || 0) > 0 &&
    Boolean(existing.paymentMethod) &&
    (existing.fulfillmentType === 'PICKUP' || Boolean(existing.address))

  if (!isComplete) return true
  return /\b(ubah|ganti|revisi|ralat|koreksi|edit|tambahan|pesanan\s+(?:tadi|barusan|sebelumnya))\b/i.test(
    String(message ?? ''),
  )
}

async function findActiveOrderForProof(sender) {
  const phone = normalizePhone(sender)
  return prisma.order.findFirst({
    where: {
      OR: [
        { customerPhone: { in: [sender, phone] } },
        { messages: { some: { sender: { in: [sender, phone] } } } },
      ],
      status: { in: ['BARU', 'DIKONFIRMASI', 'DIPROSES'] },
      paymentStatus: { in: ['BELUM_BAYAR', 'MENUNGGU_VERIFIKASI', 'MENUNGGU_PEMBAYARAN'] },
    },
    orderBy: { createdAt: 'desc' },
  })
}

async function attachWhatsappProof({ orderId, fileName, mimeType, buffer }) {
  const destPath = path.join(proofStorageRoot, fileName)
  fs.writeFileSync(destPath, buffer)

  await prisma.$transaction(async (tx) => {
    await tx.orderPaymentProof.upsert({
      where: { orderId },
      update: {
        storageKey: fileName,
        originalFileName: `wa-${fileName}`,
        mimeType,
        fileSize: buffer.length,
        imageData: buffer,
        uploadedAt: new Date(),
        verificationStatus: 'UNVERIFIED',
        verifiedAt: null,
        verifiedById: null,
        note: 'Bukti transfer dikirim via WhatsApp',
      },
      create: {
        orderId,
        storageKey: fileName,
        originalFileName: `wa-${fileName}`,
        mimeType,
        fileSize: buffer.length,
        imageData: buffer,
        note: 'Bukti transfer dikirim via WhatsApp',
      },
    })

    await tx.order.update({
      where: { id: orderId },
      data: {
        paymentStatus: 'MENUNGGU_VERIFIKASI',
        paymentMethod: 'NON_TUNAI',
      },
    })

    await tx.orderEvent.create({
      data: {
        orderId,
        status: 'BUKTI_DIUPLOAD',
        note: 'Bukti transfer diunggah pelanggan via WhatsApp',
        actorType: 'CUSTOMER',
      },
    })
  })

  return analyzeAndAnnotateOrderProof({ orderId }).catch(() => null)
}

async function buildEffectiveWhatsappDraft({ sender, currentId, body, products, existingOrder }) {
  const currentDraft = body ? parseOrderDraft({ message: body, products }) : null
  if (existingOrder || (currentDraft && isOrderReadyToCreate(currentDraft))) {
    return currentDraft
  }

  const recentRows = await prisma.whatsappMessage.findMany({
    where: {
      sender,
      direction: 'IN',
      orderId: null,
      id: currentId ? { not: currentId } : undefined,
      body: { not: null },
      createdAt: { gte: new Date(Date.now() - MULTI_TURN_DRAFT_WINDOW_MS) },
    },
    orderBy: { createdAt: 'desc' },
    take: 3,
    select: { body: true },
  })

  const priorBodies = recentRows.reverse().map((r) => r.body).filter(Boolean)
  if (priorBodies.length === 0) return currentDraft

  let merged = null
  for (const prevText of priorBodies) {
    const prevDraft = parseOrderDraft({ message: prevText, products })
    if (hasPartialOrderData(prevDraft)) {
      merged = mergeOrderDrafts(merged, prevDraft)
    }
  }

  if (!merged) return currentDraft
  if (!currentDraft) return merged
  return hasPartialOrderData(currentDraft) ? mergeOrderDrafts(merged, currentDraft) : currentDraft
}

async function createDraftOrder({ message, sender, contactName, products, draft: preParsedDraft, allowDuplicateOpen = false }) {
  if (!allowDuplicateOpen) {
    const existing = await findOpenOrder(sender)
    if (existing && isWhatsappOrderEditable(existing, message)) return { order: existing, created: false }
  }

  const productList =
    products ||
    (await prisma.product.findMany({
      where: { isActive: true },
      select: { id: true, name: true, price: true },
      orderBy: { createdAt: 'asc' },
    }))

  const draft = preParsedDraft || parseOrderDraft({ message, products: productList })
  const orderNumber = await generateOrderNumber()

  const items = draft.items.map((item) => ({
    productId: item.productId,
    productNameSnapshot: item.productName,
    unitPriceSnapshot: item.unitPrice,
    quantity: item.quantity,
    subtotal: item.unitPrice * item.quantity,
  }))

  const totalAmount = items.length
    ? items.reduce((sum, item) => sum + item.subtotal, 0)
    : null

  const phone = normalizePhone(sender)
  const resolvedCustomerPhone = draft?.customerPhone || sender
  const resolvedCustomerName = draft.customerName || contactName || null
  const customer = await prisma.customer.upsert({
    where: { phone },
    update: { ...(resolvedCustomerName ? { name: resolvedCustomerName } : {}) },
    create: { phone, name: resolvedCustomerName, address: draft.address ?? null },
  })

  const fulfillmentType = draft.fulfillmentType || (draft.address ? 'DELIVERY' : 'PICKUP')

  const order = await prisma.order.create({
    data: {
      orderNumber,
      source: 'WHATSAPP',
      status: 'BARU',
      fulfillmentType,
      customerId: customer.id,
      customerName: resolvedCustomerName,
      customerPhone: resolvedCustomerPhone,
      address: draft.address,
      notes: draft.notes,
      paymentMethod: draft.paymentMethod,
      totalAmount,
      items: items.length ? { create: items } : undefined,
      events: {
        create: {
          status: 'BARU',
          note: 'Pesanan dibuat otomatis dari WhatsApp',
          actorType: 'SYSTEM',
        },
      },
    },
    include: { items: true },
  })

  return { order, created: true }
}

async function processOrUpdateDraftOrder({ message, sender, contactName, products, draft, existingOrder = null }) {
  const existing = existingOrder ?? (await findOpenOrder(sender))
  if (existing && isWhatsappOrderEditable(existing, message)) {
    const updates = {}
    if (draft.customerName && (!existing.customerName || existing.customerName !== draft.customerName)) {
      updates.customerName = draft.customerName
      if (existing.customerId) {
        await prisma.customer
          .update({
            where: { id: existing.customerId },
            data: { name: draft.customerName },
          })
          .catch(() => {})
      }
    }
    if (draft.customerPhone && existing.customerPhone !== draft.customerPhone) {
      updates.customerPhone = draft.customerPhone
    }
    if (draft.fulfillmentType && existing.fulfillmentType !== draft.fulfillmentType) {
      updates.fulfillmentType = draft.fulfillmentType
    }
    if (draft.address && (!existing.address || existing.address !== draft.address)) {
      updates.address = draft.address
      updates.fulfillmentType = 'DELIVERY'
    }
    if (draft.paymentMethod && existing.paymentMethod !== draft.paymentMethod) {
      updates.paymentMethod = draft.paymentMethod
    }

    const existingItems = existing.items || []
    if (existingItems.length === 0 && draft.items.length > 0) {
      const newItems = draft.items.map((item) => ({
        orderId: existing.id,
        productId: item.productId,
        productNameSnapshot: item.productName,
        unitPriceSnapshot: item.unitPrice,
        quantity: item.quantity,
        subtotal: item.unitPrice * item.quantity,
      }))
      await prisma.orderItem.createMany({ data: newItems })
      updates.totalAmount = newItems.reduce((sum, i) => sum + (i.subtotal ?? 0), 0)
    }

    if (Object.keys(updates).length > 0) {
      const updatedOrder = await prisma.order.update({
        where: { id: existing.id },
        data: updates,
        include: { items: true },
      })
      return { order: updatedOrder, created: false }
    }
    return { order: existing, created: false }
  }

  if (!isOrderReadyToCreate(draft, contactName)) {
    return { order: null, created: false }
  }

  return createDraftOrder({ message, sender, contactName, products, draft, allowDuplicateOpen: true })
}

function sanitizeExtension(extension, mimeType) {
  const raw = String(extension ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
  if (raw && raw.length <= 5) return raw
  const fromMime = String(mimeType ?? '').split('/')[1]
  if (fromMime && /^[a-z0-9]{2,5}$/.test(fromMime)) return fromMime
  return 'bin'
}

/** Salin lampiran dari Fonnte (URL sementara) ke penyimpanan privat server. */
async function downloadAttachment({ messageId, url, extension }) {
  try {
    const response = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: env.FONNTE_TIMEOUT_MS,
      maxContentLength: env.WA_MEDIA_MAX_BYTES,
      validateStatus: () => true,
    })
    if (response.status < 200 || response.status >= 300) return null

    let mimeType = String(response.headers?.['content-type'] ?? '')
    const ext = sanitizeExtension(extension, mimeType)
    const isImageExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext)
    const isImageMime = mimeType.startsWith('image/')

    if (!isImageMime && !isImageExt) return null
    if (!isImageMime) {
      mimeType = `image/${ext === 'jpg' ? 'jpeg' : ext}`
    }

    const buffer = Buffer.from(response.data)
    if (buffer.length === 0 || buffer.length > env.WA_MEDIA_MAX_BYTES) return null

    const fileName = `${crypto.randomUUID()}.${ext || 'jpg'}`
    fs.writeFileSync(path.join(mediaRoot, fileName), buffer)

    await prisma.whatsappMessage.update({
      where: { id: messageId },
      data: {
        mediaStorageKey: fileName,
        mediaMimeType: mimeType,
        mediaSize: buffer.length,
        mediaData: buffer,
      },
    })

    return { fileName, mimeType, buffer }
  } catch {
    return null
  }
}

export async function handleInboundMessage(payload) {
  const sender = String(payload?.sender ?? '').trim()
  if (!sender) return

  if (env.WA_DEVICE && payload?.device && normalizePhone(payload.device) !== normalizePhone(env.WA_DEVICE)) {
    return
  }

  const dedupeKey = buildDedupeKey(payload)
  if (dedupeKey) {
    const duplicate = await prisma.whatsappMessage.findUnique({
      where: { dedupeKey },
      select: { id: true },
    })
    if (duplicate) return
  }

  const body = String(payload?.message ?? '').trim() || null

  // --- Pengaman anti-loop: abaikan pesan milik sendiri / pantulan Fonnte sebelum dicatat ---
  if (isOwnNumber(sender)) {
    console.warn('[wa] dilewati: pesan berasal dari nomor device sendiri.')
    return
  }

  if (isFonnteEcho(body) || (await isEchoOfOurReply(sender, body))) {
    console.warn('[wa] dilewati: terdeteksi pantulan balasan sendiri (anti-loop).')
    return
  }

  const contactName = String(payload?.name ?? '').trim() || null
  const history = await loadHistory(sender, env.WA_HISTORY_LIMIT)

  const classification = body
    ? await classifyMessage(body)
    : { available: false, reason: 'Pesan tanpa teks.' }

  let intent = resolveIntent(body ?? '', classification)

  const rawMediaUrl = payload?.url || payload?.file
  const mediaUrl = rawMediaUrl ? String(rawMediaUrl) : null

  const inbound = await prisma.whatsappMessage
    .create({
      data: {
        direction: 'IN',
        device: payload?.device ? String(payload.device) : null,
        sender,
        contactName,
        body,
        inboxId:
          payload?.inboxid !== undefined && payload?.inboxid !== null
            ? String(payload.inboxid)
            : null,
        dedupeKey,
        mediaUrl,
        classificationLabel: classification.available
          ? classification.label
          : `rules:${intent}`,
        classificationConfidence: classification.available ? classification.confidence : null,
      },
    })
    .catch((error) => {
      if (error?.code === 'P2002') return null
      throw error
    })

  if (!inbound) return

  const waConfig = await getWhatsappConfig()

  let attachment = null
  if (mediaUrl) {
    attachment = await downloadAttachment({
      messageId: inbound.id,
      url: mediaUrl,
      extension: payload?.extension,
    })
  }

  // 1) Otomatis deteksi bukti transfer jika ada foto struk dan pesanan aktif
  let proofOrder = null
  let proofVision = null
  if (attachment) {
    proofOrder = await findActiveOrderForProof(sender)
    if (proofOrder) {
      try {
        proofVision = await attachWhatsappProof({
          orderId: proofOrder.id,
          fileName: attachment.fileName,
          mimeType: attachment.mimeType,
          buffer: attachment.buffer,
        })
        await prisma.whatsappMessage.update({
          where: { id: inbound.id },
          data: { orderId: proofOrder.id },
        })
      } catch (err) {
        console.error('[wa] gagal melampirkan bukti transfer otomatis:', err?.message)
      }
    }
  }

  // 2) Ekstraksi pesanan dari percakapan (baik saat chat bot maupun chat admin asli)
  let order = proofOrder
  let activeDraft = null
  if (waConfig.autoOrder) {
    const products = await prisma.product.findMany({
      where: { isActive: true },
      select: { id: true, name: true, price: true },
      orderBy: { createdAt: 'asc' },
    })
    const rawExisting = await findOpenOrder(sender)
    const existing = isWhatsappOrderEditable(rawExisting, body) ? rawExisting : null
    const draft = body
      ? await buildEffectiveWhatsappDraft({
          sender,
          currentId: inbound.id,
          body,
          products,
          existingOrder: existing,
        })
      : { items: [] }
    activeDraft = draft

    const hasDraftActivity = Boolean(draft && hasPartialOrderData(draft))
    const hasOrderUpdate =
      existing &&
      (draft?.customerName ||
        draft?.customerPhone ||
        draft?.fulfillmentType ||
        draft?.address ||
        draft?.paymentMethod ||
        draft?.items?.length > 0)

    if (draft?.items?.length > 0 || hasOrderUpdate || (hasDraftActivity && intent === 'lainnya')) {
      intent = 'pemesanan'
    }

    const shouldProcess =
      (draft?.items?.length > 0 || hasOrderUpdate || intent === 'pemesanan') && !proofOrder

    if (shouldProcess) {
      try {
        const result = await processOrUpdateDraftOrder({
          message: body ?? '',
          sender,
          contactName,
          products,
          draft,
          existingOrder: existing,
        })
        order = result.order
        if (order?.id) {
          await prisma.whatsappMessage.update({
            where: { id: inbound.id },
            data: {
              orderId: order.id,
              classificationLabel: 'pemesanan',
            },
          })
        }
      } catch (error) {
        console.error('[wa] gagal memproses draf pesanan:', error?.message)
      }
    }
  }

  // Bot nonaktif: pesan tetap tercatat di dashboard, tetapi tidak dibalas.
  if (!waConfig.enabled) return

  if (await isReplyBurstExceeded(sender)) {
    console.error(
      `[wa] dilewati: batas ${env.WA_MAX_REPLIES_PER_MINUTE} balasan/menit untuk nomor ini tercapai.`,
    )
    return
  }

  // 3) Fitur Human Handover: Jika admin manusia sedang mengambil alih obrolan, bot TIDAK membalas
  const isHumanHandling = await isHumanAdminHandling(sender)
  if (isHumanHandling) {
    console.log(`[wa] percakapan dengan ${sender} sedang ditangani admin manusia; bot tidak membalas.`)
    return
  }

  // 4) Balasan otomatis jika bukti transfer berhasil diterima
  if (proofOrder) {
    let proofReply = `Terima kasih! Bukti transfer untuk pesanan #${proofOrder.orderNumber} telah kami terima dan masuk ke sistem untuk diverifikasi petugas depot. 🙏`
    if (proofVision?.matchStatus === 'BUKAN_STRUK') {
      proofReply = `Foto sudah kami terima untuk pesanan #${proofOrder.orderNumber}, namun sistem mendeteksi foto tersebut kemungkinan bukan struk transfer/QRIS. Jika salah kirim, silakan kirim ulang foto bukti transfer yang jelas ya kak. 🙏`
    } else if (proofVision?.matchStatus === 'NOMINAL_BEDA' && proofVision?.detectedAmount) {
      proofReply = `Foto sudah kami terima untuk pesanan #${proofOrder.orderNumber}, namun nominal yang terbaca (${formatRupiah(proofVision.detectedAmount)}) tampak berbeda dengan total pesanan. Petugas akan mengecek manual, atau silakan kirim ulang bukti jika salah kirim. 🙏`
    } else if (proofVision?.detectedAmount) {
      proofReply = `Terima kasih! Bukti transfer untuk pesanan #${proofOrder.orderNumber} telah kami terima (Vision AI terbaca ${formatRupiah(proofVision.detectedAmount)}) dan masuk ke sistem untuk diverifikasi petugas depot. 🙏`
    }
    rememberSentBody(sender, proofReply)
    try {
      await sendWhatsappMessage({
        target: sender,
        message: proofReply,
        inboxId: payload?.inboxid ?? null,
      })
      await prisma.whatsappMessage.create({
        data: {
          direction: 'OUT',
          device: payload?.device ? String(payload.device) : null,
          sender,
          contactName,
          body: proofReply,
          orderId: proofOrder.id,
          classificationLabel: 'BOT',
        },
      })
    } catch (err) {
      console.error('[wa] gagal mengirim konfirmasi bukti transfer:', err?.message)
    }
    return
  }

  let reply

  if (!body) {
    reply = ATTACHMENT_REPLY
  } else if (waConfig.replyMode === 'ai') {
    try {
      const result = await respondToMessage({
        text: body,
        history,
        classification,
        context: {
          channel: 'WHATSAPP',
          senderPhone: sender,
          contactName,
          existingOrder: order,
          allowOrderCreation: true,
        },
      })
      reply = result.reply
      if (!order && result.createdOrder) {
        order = result.createdOrder
        await prisma.whatsappMessage
          .update({
            where: { id: inbound.id },
            data: { orderId: order.id, classificationLabel: 'pemesanan' },
          })
          .catch(() => {})
      }
      } catch (error) {
      console.error('[wa] gagal menyusun balasan AI, beralih ke balasan aturan depot:', error?.message)
      try {
        const knowledge = await loadKnowledgeBase()
        reply = buildRuleBasedReply({
          intent,
          profile: knowledge.profile,
          products: knowledge.products,
          order,
          draft: activeDraft,
          channel: 'WHATSAPP',
          customerPhone: order?.customerPhone || activeDraft?.customerPhone || null,
        })
      } catch (err2) {
        reply = FALLBACK_REPLY
      }
    }
  } else {
    // Mode aturan: jawaban diambil dari database depot, tanpa memanggil LLM.
    try {
      const knowledge = await loadKnowledgeBase()
      reply = buildRuleBasedReply({
        intent,
        profile: knowledge.profile,
        products: knowledge.products,
        order,
        draft: activeDraft,
        channel: 'WHATSAPP',
        customerPhone: order?.customerPhone || activeDraft?.customerPhone || null,
      })
    } catch (error) {
      console.error('[wa] gagal menyusun balasan aturan:', error?.message)
      reply = FALLBACK_REPLY
    }
  }

  // Otomatis lampirkan foto QRIS jika pesanan diset NON_TUNAI atau user minta QRIS di luar draf gagal.
  const isQrisAskedByCustomer =
    /\b(qris|barcode|rekening|minta\s+qris|kirim\s+qris|lihat\s+qris)\b/i.test(body ?? '') &&
    !(intent === 'pemesanan' && !order)
  const isOrderNonTunai = Boolean(order && order.paymentMethod === 'NON_TUNAI')
  const shouldAttachQris = isQrisAskedByCustomer || isOrderNonTunai
  const qrisAsset = shouldAttachQris ? await loadQrisAsset() : null
  const qrisBuffer = qrisAsset?.buffer ?? null
  const qrisMerchantName =
    qrisAsset?.merchantName ||
    (isOrderNonTunai ? await getQrisMerchantName() : 'RAFFA NAGOK')

  // Hanya tempelkan nomor nota jika order benar-benar sudah ada dan tercatat lengkap di database
  if (order && order.orderNumber && waConfig.replyMode === 'ai' && isOrderReadyToCreate(order, contactName)) {
    const clientOrigin = getPrimaryWebOrigin()
    const trackingUrl = order.accessToken ? `${clientOrigin}/pesanan/${order.orderNumber}?token=${order.accessToken}` : null
    let footer = `\n\nPesanan Anda tercatat dengan nomor ${order.orderNumber}.`
    if (order.paymentMethod === 'NON_TUNAI') {
      const qrisVersion = qrisAsset?.updatedAt ? new Date(qrisAsset.updatedAt).getTime() : null
      const qrisLink =
        trackingUrl ||
        getPublicQrisImageUrl({
          origin: clientOrigin,
          version: Number.isFinite(qrisVersion) ? qrisVersion : null,
        })
      footer += `\n\n📌 Barcode QRIS (A/N: ${qrisMerchantName}) dapat dilihat di sini:\n${qrisLink}\n\nSetelah transfer, foto bukti transfer bisa langsung dikirim ke chat ini. 🙏`
    } else {
      footer += ` Petugas depot akan mengonfirmasi detail dan totalnya.`
    }
    reply = `${reply}${footer}`
  }

  rememberSentBody(sender, reply)

  try {
    await sendWhatsappMessage({
      target: sender,
      message: reply,
      fileBuffer: qrisBuffer,
      fileName: qrisAsset?.fileName || 'qris.png',
      mimeType: qrisAsset?.mimeType || 'image/png',
      inboxId: payload?.inboxid ?? null,
    })

    await prisma.whatsappMessage.create({
      data: {
        direction: 'OUT',
        device: payload?.device ? String(payload.device) : null,
        sender,
        contactName,
        body: reply,
        orderId: order?.id ?? null,
        classificationLabel: 'BOT',
        mediaUrl: qrisBuffer ? '/api/public/qris.png' : null,
      },
    })
  } catch (error) {
    console.error('[wa] gagal mengirim balasan:', error?.message)
  }
}
