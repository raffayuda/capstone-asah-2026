import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { env } from '../../config/env.js'
import { classifyMessage } from '../ai/classifier.js'
import { respondToMessage } from '../ai/chat.js'
import { loadKnowledgeBase, formatRupiah } from '../ai/knowledge.js'
import { ApiError } from '../errors.js'
import { analyzeAndAnnotateOrderProof } from '../orders-service.js'
import { getPrimaryWebOrigin } from '../origin.js'
import { prisma } from '../prisma.js'
import { getQrisMerchantName, loadQrisAsset } from '../qris.js'
import { resolveStorageDir } from '../storage-path.js'
import { generateOrderNumber } from '../transactions-service.js'
import { proofAbsolutePath } from '../upload.js'
import { resolveIntent } from '../whatsapp/intent.js'
import {
  extractPhoneFromText,
  hasPartialOrderData,
  isOrderReadyToCreate,
  mergeOrderDrafts,
  normalizePhoneNumber as normalizePhone,
  parseOrderDraft,
} from '../whatsapp/order-parser.js'
import { buildRuleBasedReply } from '../whatsapp/reply.js'
import {
  downloadTelegramFileBuffer,
  getTelegramConfig,
  getTelegramFile,
  sendTelegramMessage,
  sendTelegramPhoto,
} from './client.js'

const mediaRoot = resolveStorageDir(env.TELEGRAM_MEDIA_DIR)
const OPEN_ORDER_WINDOW_MS = 60 * 60 * 1000
const MULTI_TURN_DRAFT_WINDOW_MS = 15 * 60 * 1000

const FALLBACK_REPLY =
  'Terima kasih, pesan Anda sudah kami terima. Petugas depot akan segera membalas.'

const ATTACHMENT_REPLY =
  'Terima kasih, foto Anda sudah kami terima dan akan diperiksa petugas depot.\n' +
  'Jika ini bukti transfer pembayaran, pastikan Anda sudah membuat pesanan agar dapat langsung kami cocokkan. 🙏'

export function telegramMediaPath(storageKey) {
  const resolved = path.resolve(mediaRoot, storageKey)
  if (!resolved.startsWith(mediaRoot)) {
    throw ApiError.badRequest('Lokasi berkas tidak valid.')
  }
  return resolved
}

async function loadHistory(chatId, limit) {
  if (!limit) return []
  const rows = await prisma.telegramMessage.findMany({
    where: { chatId, body: { not: null } },
    orderBy: { createdAt: 'desc' },
    take: limit,
    select: { direction: true, body: true },
  })
  return rows.reverse().map((row) => ({
    role: row.direction === 'IN' ? 'user' : 'assistant',
    content: row.body,
  }))
}

async function findCustomerByTelegram({ chatId, phone, contactName, username }) {
  const byTelegram = await prisma.customer.findUnique({
    where: { telegramChatId: chatId },
  })

  if (phone) {
    const normalized = normalizePhone(phone)
    if (normalized.length >= 9) {
      if (byTelegram && byTelegram.phone === normalized) {
        return prisma.customer.update({
          where: { id: byTelegram.id },
          data: {
            ...(contactName && !byTelegram.name ? { name: contactName } : {}),
            ...(username ? { telegramUsername: username } : {}),
          },
        })
      }

      const byPhone = await prisma.customer.findUnique({ where: { phone: normalized } })
      if (byPhone) {
        return prisma.$transaction(async (tx) => {
          if (byTelegram && byTelegram.id !== byPhone.id) {
            await tx.customer.update({
              where: { id: byTelegram.id },
              data: { telegramChatId: null },
            })
          }
          return tx.customer.update({
            where: { id: byPhone.id },
            data: {
              telegramChatId: chatId,
              ...(username ? { telegramUsername: username } : {}),
              ...(contactName && !byPhone.name ? { name: contactName } : {}),
            },
          })
        })
      }

      return prisma.$transaction(async (tx) => {
        if (byTelegram) {
          await tx.customer.update({
            where: { id: byTelegram.id },
            data: { telegramChatId: null },
          })
        }
        return tx.customer.create({
          data: {
            phone: normalized,
            name: contactName || null,
            telegramChatId: chatId,
            telegramUsername: username || null,
          },
        })
      })
    }
  }

  return byTelegram
}

async function findOpenTelegramOrder(customer) {
  if (!customer) return null
  return prisma.order.findFirst({
    where: {
      customerId: customer.id,
      source: 'TELEGRAM',
      status: { in: ['BARU', 'DIKONFIRMASI', 'DIPROSES'] },
      createdAt: { gte: new Date(Date.now() - OPEN_ORDER_WINDOW_MS) },
    },
    orderBy: { createdAt: 'desc' },
    include: { items: true },
  })
}

function isExistingOrderStillEditable(existing, draft, message) {
  if (!existing) return false
  const isComplete =
    (existing.items?.length || 0) > 0 &&
    Boolean(existing.paymentMethod) &&
    (existing.fulfillmentType === 'PICKUP' || Boolean(existing.address))

  if (!isComplete) return true

  const asksModification = /\b(ubah|ganti|revisi|ralat|koreksi|edit|tambahan|pesanan\s+(?:tadi|barusan|sebelumnya))\b/i.test(
    String(message ?? ''),
  )
  if (asksModification) return true

  // Jika pesanan sebelumnya sudah lengkap dan pesan baru hanya sapaan/niat pesan baru ("halo mau pesen galon")
  // atau sudah menyebut item baru lagi, anggap ini pesanan BARU, jangan bajak pesanan lama.
  return false
}

async function findActiveOrderForProof(customer) {
  if (!customer) return null
  return prisma.order.findFirst({
    where: {
      customerId: customer.id,
      status: { in: ['BARU', 'DIKONFIRMASI', 'DIPROSES'] },
      paymentStatus: { in: ['BELUM_BAYAR', 'MENUNGGU_VERIFIKASI', 'MENUNGGU_PEMBAYARAN'] },
    },
    orderBy: { createdAt: 'desc' },
  })
}

async function attachTelegramProof({ orderId, fileName, mimeType, buffer }) {
  const destPath = proofAbsolutePath(fileName)
  fs.writeFileSync(destPath, buffer)

  await prisma.$transaction(async (tx) => {
    await tx.orderPaymentProof.upsert({
      where: { orderId },
      update: {
        storageKey: fileName,
        originalFileName: `tg-${fileName}`,
        mimeType,
        fileSize: buffer.length,
        imageData: buffer,
        uploadedAt: new Date(),
        verificationStatus: 'UNVERIFIED',
        verifiedAt: null,
        verifiedById: null,
        note: 'Bukti transfer dikirim via Telegram',
      },
      create: {
        orderId,
        storageKey: fileName,
        originalFileName: `tg-${fileName}`,
        mimeType,
        fileSize: buffer.length,
        imageData: buffer,
        note: 'Bukti transfer dikirim via Telegram',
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
        note: 'Bukti transfer diunggah pelanggan via Telegram',
        actorType: 'CUSTOMER',
      },
    })
  })

  return analyzeAndAnnotateOrderProof({ orderId }).catch(() => null)
}

async function downloadInboundMedia(message) {
  const photos = Array.isArray(message?.photo) ? message.photo : []
  const bestPhoto = photos.length > 0 ? photos[photos.length - 1] : null
  const doc =
    !bestPhoto && message?.document?.mime_type?.startsWith('image/')
      ? message.document
      : null

  const fileId = bestPhoto?.file_id || doc?.file_id
  if (!fileId) return null

  try {
    const fileInfo = await getTelegramFile(fileId)
    if (!fileInfo?.file_path) return null
    const { buffer, mimeType } = await downloadTelegramFileBuffer(fileInfo.file_path)
    if (buffer.length === 0 || buffer.length > env.TELEGRAM_MEDIA_MAX_BYTES) return null

    const extMatch = path.extname(fileInfo.file_path).toLowerCase()
    const ext = ['.jpg', '.jpeg', '.png', '.webp'].includes(extMatch) ? extMatch : '.jpg'
    const fileName = `${crypto.randomUUID()}${ext}`
    fs.writeFileSync(path.join(mediaRoot, fileName), buffer)

    return {
      fileId,
      fileName,
      mimeType: mimeType.startsWith('image/') ? mimeType : 'image/jpeg',
      buffer,
    }
  } catch (error) {
    console.error('[telegram] gagal mengunduh foto:', error?.message)
    return null
  }
}

async function buildEffectiveTelegramDraft({ chatId, currentId, body, products, existingOrder }) {
  const currentDraft = body ? parseOrderDraft({ message: body, products }) : null
  if (existingOrder || (currentDraft && isOrderReadyToCreate(currentDraft))) {
    return currentDraft
  }

  const recentRows = await prisma.telegramMessage.findMany({
    where: {
      chatId,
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

  const priorBodies = recentRows
    .reverse()
    .map((r) => r.body)
    .filter((text) => text && text !== '/start')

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

async function processOrUpdateTelegramOrder({ customer, message, contactName, products, draft, existingOrder = null }) {
  const existing = existingOrder ?? (await findOpenTelegramOrder(customer))
  if (existing && isExistingOrderStillEditable(existing, draft, message)) {
    const updates = {}
    if (draft.customerName && existing.customerName !== draft.customerName) {
      updates.customerName = draft.customerName
    }
    if (draft.fulfillmentType && existing.fulfillmentType !== draft.fulfillmentType) {
      updates.fulfillmentType = draft.fulfillmentType
    }
    if (draft.address && existing.address !== draft.address) {
      updates.address = draft.address
      updates.fulfillmentType = 'DELIVERY'
    }
    if (draft.paymentMethod && existing.paymentMethod !== draft.paymentMethod) {
      updates.paymentMethod = draft.paymentMethod
    }

    if ((existing.items || []).length === 0 && draft.items.length > 0) {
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
      const updated = await prisma.order.update({
        where: { id: existing.id },
        data: updates,
        include: { items: true },
      })
      return { order: updated, created: false }
    }
    return { order: existing, created: false }
  }

  if (!isOrderReadyToCreate(draft, contactName)) {
    return { order: null, created: false }
  }

  const orderNumber = await generateOrderNumber()
  const items = draft.items.map((item) => ({
    productId: item.productId,
    productNameSnapshot: item.productName,
    unitPriceSnapshot: item.unitPrice,
    quantity: item.quantity,
    subtotal: item.unitPrice * item.quantity,
  }))
  const subtotal = items.reduce((sum, item) => sum + item.subtotal, 0)
  const fulfillmentType = draft.fulfillmentType || (draft.address ? 'DELIVERY' : 'PICKUP')
  const deliveryFee = fulfillmentType === 'DELIVERY' ? env.ORDER_DELIVERY_FEE : 0
  const totalAmount = items.length ? subtotal + deliveryFee : null

  const resolvedName = draft.customerName || customer.name || contactName || null

  const order = await prisma.order.create({
    data: {
      orderNumber,
      source: 'TELEGRAM',
      status: 'BARU',
      fulfillmentType,
      customerId: customer.id,
      customerName: resolvedName,
      customerPhone: customer.phone,
      address: fulfillmentType === 'DELIVERY' ? draft.address : null,
      notes: draft.notes || message.slice(0, 300),
      paymentMethod: draft.paymentMethod,
      subtotal: items.length ? subtotal : null,
      deliveryFee,
      totalAmount,
      items: items.length ? { create: items } : undefined,
      events: {
        create: {
          status: 'BARU',
          note: 'Pesanan dibuat otomatis dari Telegram',
          actorType: 'SYSTEM',
        },
      },
    },
    include: { items: true },
  })

  return { order, created: true }
}

export async function handleTelegramUpdate(update) {
  const message = update?.message
  if (!message || message?.from?.is_bot) return

  const chatId = String(message?.chat?.id ?? '').trim()
  if (!chatId) return

  const dedupeKey =
    update?.update_id !== undefined
      ? `tg-upd-${update.update_id}`
      : message?.message_id !== undefined
        ? `tg-msg-${chatId}-${message.message_id}`
        : null

  if (dedupeKey) {
    const existing = await prisma.telegramMessage.findUnique({
      where: { dedupeKey },
      select: { id: true },
    })
    if (existing) return
  }

  const from = message.from ?? {}
  const contactName =
    [from.first_name, from.last_name].filter(Boolean).join(' ').trim() ||
    message.chat?.title ||
    null
  const username = from.username ? String(from.username) : null
  const body = String(message.text ?? message.caption ?? '').trim() || null
  const sharedPhone = message.contact?.phone_number || extractPhoneFromText(body)

  const customer = await findCustomerByTelegram({
    chatId,
    phone: sharedPhone,
    contactName,
    username,
  })

  const attachment = await downloadInboundMedia(message)
  const history = await loadHistory(chatId, env.WA_HISTORY_LIMIT)

  const classification = body
    ? await classifyMessage(body)
    : { available: false, reason: 'Pesan tanpa teks.' }
  let intent = resolveIntent(body ?? '', classification)

  const inbound = await prisma.telegramMessage
    .create({
      data: {
        direction: 'IN',
        chatId,
        username,
        contactName,
        body,
        messageId: message.message_id !== undefined ? String(message.message_id) : null,
        dedupeKey,
        mediaFileId: attachment?.fileId ?? null,
        mediaStorageKey: attachment?.fileName ?? null,
        mediaMimeType: attachment?.mimeType ?? null,
        mediaSize: attachment?.buffer?.length ?? null,
        mediaData: attachment?.buffer ?? null,
        classificationLabel: classification.available ? classification.label : `rules:${intent}`,
        classificationConfidence: classification.available ? classification.confidence : null,
      },
    })
    .catch((error) => {
      if (error?.code === 'P2002') return null
      throw error
    })

  if (!inbound) return

  const tgConfig = await getTelegramConfig()

  // 1) Deteksi bukti pembayaran foto dari pelanggan Telegram
  if (attachment) {
    const proofOrder = await findActiveOrderForProof(customer)
    if (proofOrder) {
      const visionAnalysis = await attachTelegramProof({
        orderId: proofOrder.id,
        fileName: attachment.fileName,
        mimeType: attachment.mimeType,
        buffer: attachment.buffer,
      })
      await prisma.telegramMessage.update({
        where: { id: inbound.id },
        data: { orderId: proofOrder.id },
      })

      if (tgConfig.enabled) {
        let reply = `Terima kasih! Bukti pembayaran untuk pesanan #${proofOrder.orderNumber} telah kami terima dan masuk antrean verifikasi petugas depot. 🙏`
        if (visionAnalysis?.matchStatus === 'BUKAN_STRUK') {
          reply = `Foto sudah kami terima untuk pesanan #${proofOrder.orderNumber}, namun sistem mendeteksi foto kemungkinan bukan bukti transfer/QRIS. Jika salah kirim, silakan kirim ulang foto struk transfer yang jelas ya kak agar dapat diverifikasi petugas. 🙏`
        } else if (visionAnalysis?.matchStatus === 'NOMINAL_BEDA' && visionAnalysis?.detectedAmount) {
          reply = `Foto sudah kami terima untuk pesanan #${proofOrder.orderNumber}, namun nominal yang terbaca (${formatRupiah(visionAnalysis.detectedAmount)}) tampak berbeda dengan total pesanan. Petugas akan mengecek manual, atau silakan kirim ulang bukti jika salah kirim. 🙏`
        } else if (visionAnalysis?.detectedAmount) {
          reply = `Terima kasih! Bukti pembayaran untuk pesanan #${proofOrder.orderNumber} telah kami terima (Vision AI terbaca ${formatRupiah(visionAnalysis.detectedAmount)}) dan masuk antrean verifikasi petugas depot. 🙏`
        }
        await sendTelegramMessage({ chatId, text: reply }).catch(() => {})
        await prisma.telegramMessage.create({
          data: {
            direction: 'OUT',
            chatId,
            username,
            contactName,
            body: reply,
            orderId: proofOrder.id,
            classificationLabel: 'BOT',
          },
        })
      }
      return
    }
  }

  // 2) Ekstraksi pesanan jika sudah punya nomor HP (termasuk lanjutkan draf setelah kirim kontak)
  let order = null
  let activeDraft = null
  let needsPhoneForOrder = false

  if (tgConfig.autoOrder && (body || message.contact) && body !== '/start') {
    const products = await prisma.product.findMany({
      where: { isActive: true },
      select: { id: true, name: true, price: true },
      orderBy: { createdAt: 'asc' },
    })
    const rawExisting = await findOpenTelegramOrder(customer)
    const preliminaryDraft = body ? parseOrderDraft({ message: body, products }) : null
    const existing = isExistingOrderStillEditable(rawExisting, preliminaryDraft, body) ? rawExisting : null
    const draft = await buildEffectiveTelegramDraft({
      chatId,
      currentId: inbound.id,
      body,
      products,
      existingOrder: existing,
    })
    activeDraft = draft

    const hasDraftActivity = Boolean(draft && hasPartialOrderData(draft))
    const hasIntentOrder =
      Boolean(body) &&
      (draft?.items?.length > 0 ||
        intent === 'pemesanan' ||
        Boolean(existing && (draft?.customerName || draft?.address || draft?.paymentMethod)))

    const shouldResumeAfterContact =
      Boolean(message.contact && customer?.phone && draft && isOrderReadyToCreate(draft, contactName))

    if (hasIntentOrder || shouldResumeAfterContact || (body && hasDraftActivity && intent === 'lainnya')) {
      intent = 'pemesanan'
      if (!customer?.phone) {
        needsPhoneForOrder = Boolean(draft && isOrderReadyToCreate(draft, contactName))
      } else {
        const result = await processOrUpdateTelegramOrder({
          customer,
          message: draft?.notes || body || '',
          contactName,
          products,
          draft: draft || { items: [] },
          existingOrder: existing,
        })
        order = result.order
        if (order?.id) {
          await prisma.telegramMessage.update({
            where: { id: inbound.id },
            data: { orderId: order.id, classificationLabel: 'pemesanan' },
          })
        }
      }
    }
  }

  if (!tgConfig.enabled) return

  let reply
  let replyMarkup

  if (message.contact) {
    replyMarkup = { remove_keyboard: true }
    if (order) {
      const knowledge = await loadKnowledgeBase()
      const confirmText = buildRuleBasedReply({
        intent: 'pemesanan',
        profile: knowledge.profile,
        products: knowledge.products,
        order,
        draft: activeDraft,
        channel: 'TELEGRAM',
        customerPhone: customer?.phone ?? null,
      })
      reply = `Terima kasih! Nomor HP Anda (${customer?.phone}) sudah terhubung.\n\n${confirmText}`
    } else {
      reply = `Terima kasih! Nomor HP Anda (${customer?.phone}) sudah terhubung. Sekarang Anda bisa langsung memesan galon atau mengirim foto bukti transfer di chat ini.`
    }
  } else if (body === '/start') {
    reply =
      'Halo! Selamat datang di Bot Resmi Depot Air Minum Tirta Mandiri.\n' +
      'Anda bisa tanya harga, jam buka, cek kualitas air terakhir, memesan galon isi ulang, menerima QRIS, dan mengirim foto bukti transfer langsung di sini.'
  } else if (needsPhoneForOrder) {
    reply =
      'Baik, pesanan Anda siap kami catat! Sebelum melanjutkan, silakan bagikan nomor HP/WhatsApp Anda dengan menekan tombol di bawah atau mengetik nomor HP (contoh: 081234567890) agar pesanan bisa dilacak.'
    replyMarkup = {
      keyboard: [[{ text: '📱 Bagikan Nomor HP / WhatsApp', request_contact: true }]],
      resize_keyboard: true,
      one_time_keyboard: true,
    }
  } else if (!body) {
    reply = ATTACHMENT_REPLY
  } else if (tgConfig.replyMode === 'ai') {
    try {
      const result = await respondToMessage({
        text: body,
        history,
        classification,
        context: {
          channel: 'TELEGRAM',
          senderPhone: customer?.phone ?? null,
          chatId,
          contactName,
          existingOrder: order,
          allowOrderCreation: Boolean(customer?.phone),
        },
      })
      reply = result.reply
      if (!order && result.createdOrder) {
        order = result.createdOrder
        await prisma.telegramMessage
          .update({
            where: { id: inbound.id },
            data: { orderId: order.id, classificationLabel: 'pemesanan' },
          })
          .catch(() => {})
      }
    } catch {
      const knowledge = await loadKnowledgeBase()
      reply = buildRuleBasedReply({
        intent,
        profile: knowledge.profile,
        products: knowledge.products,
        order,
        draft: activeDraft,
        channel: 'TELEGRAM',
        customerPhone: customer?.phone ?? null,
      })
    }
  } else {
    const knowledge = await loadKnowledgeBase()
    reply = buildRuleBasedReply({
      intent,
      profile: knowledge.profile,
      products: knowledge.products,
      order,
      draft: activeDraft,
      channel: 'TELEGRAM',
      customerPhone: customer?.phone ?? null,
    })
  }

  if (!replyMarkup && !customer?.phone && intent === 'pemesanan' && !message.contact) {
    replyMarkup = {
      keyboard: [[{ text: '📱 Bagikan Nomor HP / WhatsApp', request_contact: true }]],
      resize_keyboard: true,
      one_time_keyboard: true,
    }
  }

  const isQrisDirectlyAsked =
    /\b(qris|barcode|rekening|minta\s+qris|kirim\s+qris|lihat\s+qris)\b/i.test(body ?? '') &&
    !(intent === 'pemesanan' && !order)
  const shouldAttachQris = Boolean(order?.paymentMethod === 'NON_TUNAI') || isQrisDirectlyAsked
  const qrisAsset = shouldAttachQris ? await loadQrisAsset() : null
  const qrisBuffer = qrisAsset?.buffer ?? null
  const qrisMerchantName =
    qrisAsset?.merchantName ||
    (order?.paymentMethod === 'NON_TUNAI' ? await getQrisMerchantName() : 'RAFFA NAGOK')

  if (order?.orderNumber && (tgConfig.replyMode === 'ai' || !reply.includes(order.orderNumber))) {
    const clientOrigin = getPrimaryWebOrigin()
    const trackingUrl = order.accessToken
      ? `${clientOrigin}/pesanan/${order.orderNumber}?token=${order.accessToken}`
      : null
    let footer = `\n\nPesanan Anda tercatat dengan nomor ${order.orderNumber}.`
    if (order.paymentMethod === 'NON_TUNAI') {
      footer += `\n📌 QRIS (A/N: ${qrisMerchantName}) terlampir di atas. Setelah transfer, kirim langsung foto bukti transfer ke chat ini.`
    }
    if (trackingUrl) {
      footer += `\nLacak status: ${trackingUrl}`
    }
    reply = `${reply}${footer}`
  }

  try {
    if (qrisBuffer) {
      const qrisFileName = qrisAsset?.fileName || 'qris.png'
      const qrisMimeType = qrisAsset?.mimeType || 'image/png'
      if (reply.length <= 1024) {
        await sendTelegramPhoto({
          chatId,
          photoBuffer: qrisBuffer,
          fileName: qrisFileName,
          mimeType: qrisMimeType,
          caption: reply,
          replyMarkup,
        })
      } else {
        await sendTelegramPhoto({
          chatId,
          photoBuffer: qrisBuffer,
          fileName: qrisFileName,
          mimeType: qrisMimeType,
          caption: `Barcode QRIS Depot Air Minum Tirta Mandiri (A/N: ${qrisMerchantName})`,
        })
        await sendTelegramMessage({ chatId, text: reply, replyMarkup })
      }
    } else {
      await sendTelegramMessage({ chatId, text: reply, replyMarkup })
    }

    await prisma.telegramMessage.create({
      data: {
        direction: 'OUT',
        chatId,
        username,
        contactName,
        body: reply,
        orderId: order?.id ?? null,
        classificationLabel: 'BOT',
      },
    })
  } catch (error) {
    console.error('[telegram] gagal mengirim balasan:', error?.message)
  }
}
