import { z } from 'zod'

import { env } from '../config/env.js'
import { prisma } from './prisma.js'

/**
 * Pengaturan runtime Bot WhatsApp & Telegram (override dinamis via database `AiSetting`).
 *
 * Nilai `null` pada database mewarisi default dari environment variable (`WA_*` / `TELEGRAM_*`),
 * sedangkan nilai non-null langsung berlaku saat owner menekan sakelar Aktif/Nonaktif di dashboard.
 */

export async function getBotSettings() {
  const row = await prisma.aiSetting
    ?.findUnique({ where: { id: 'ai' } })
    .catch(() => null)

  const waConfigured = Boolean(env.FONNTE_TOKEN?.trim())
  const waSettingEnabled =
    typeof row?.waBotEnabled === 'boolean' ? row.waBotEnabled : env.WA_BOT_ENABLED
  const waReplyMode =
    row?.waReplyMode === 'ai' || row?.waReplyMode === 'rules'
      ? row.waReplyMode
      : env.WA_REPLY_MODE
  const waAutoOrder =
    typeof row?.waAutoOrder === 'boolean' ? row.waAutoOrder : env.WA_AUTO_ORDER

  const tgConfigured = Boolean(env.TELEGRAM_BOT_TOKEN?.trim())
  const tgSettingEnabled =
    typeof row?.telegramBotEnabled === 'boolean'
      ? row.telegramBotEnabled
      : env.TELEGRAM_BOT_ENABLED
  const tgReplyMode =
    row?.telegramReplyMode === 'ai' || row?.telegramReplyMode === 'rules'
      ? row.telegramReplyMode
      : env.TELEGRAM_REPLY_MODE
  const tgAutoOrder =
    typeof row?.telegramAutoOrder === 'boolean' ? row.telegramAutoOrder : env.TELEGRAM_AUTO_ORDER

  return {
    whatsapp: {
      configured: waConfigured,
      settingEnabled: waSettingEnabled,
      enabled: waConfigured && waSettingEnabled,
      botEnabled: waConfigured && waSettingEnabled,
      replyMode: waReplyMode,
      autoOrder: waAutoOrder,
      webhookReady: Boolean(env.WA_WEBHOOK_SECRET?.trim()),
      device: env.WA_DEVICE ?? null,
      source: typeof row?.waBotEnabled === 'boolean' ? 'database' : 'env',
      updatedAt: row?.updatedAt ?? null,
    },
    telegram: {
      configured: tgConfigured,
      settingEnabled: tgSettingEnabled,
      enabled: tgConfigured && tgSettingEnabled,
      replyMode: tgReplyMode,
      autoOrder: tgAutoOrder,
      webhookReady: Boolean(env.TELEGRAM_WEBHOOK_SECRET?.trim()),
      source: typeof row?.telegramBotEnabled === 'boolean' ? 'database' : 'env',
      updatedAt: row?.updatedAt ?? null,
    },
  }
}

export async function saveBotSettings({
  waBotEnabled,
  waReplyMode,
  waAutoOrder,
  telegramBotEnabled,
  telegramReplyMode,
  telegramAutoOrder,
  updatedById,
} = {}) {
  const data = {
    ...(waBotEnabled !== undefined ? { waBotEnabled } : {}),
    ...(waReplyMode !== undefined ? { waReplyMode } : {}),
    ...(waAutoOrder !== undefined ? { waAutoOrder } : {}),
    ...(telegramBotEnabled !== undefined ? { telegramBotEnabled } : {}),
    ...(telegramReplyMode !== undefined ? { telegramReplyMode } : {}),
    ...(telegramAutoOrder !== undefined ? { telegramAutoOrder } : {}),
    ...(updatedById !== undefined ? { updatedById } : {}),
  }

  await prisma.aiSetting.upsert({
    where: { id: 'ai' },
    update: data,
    create: { id: 'ai', ...data },
  })

  return getBotSettings()
}

export const botSettingsPatchSchema = z
  .object({
    enabled: z.boolean().nullable().optional(),
    replyMode: z.enum(['rules', 'ai']).nullable().optional(),
    autoOrder: z.boolean().nullable().optional(),
  })
  .refine(
    (value) =>
      value.enabled !== undefined ||
      value.replyMode !== undefined ||
      value.autoOrder !== undefined,
    { message: 'Minimal satu pengaturan bot harus diisi.' },
  )

export async function updateChannelBotSettings(channel, body, updatedById) {
  const prefix = channel === 'telegram' ? 'telegram' : 'wa'
  const enabledKey = prefix === 'telegram' ? 'telegramBotEnabled' : 'waBotEnabled'
  const replyModeKey = `${prefix}ReplyMode`
  const autoOrderKey = `${prefix}AutoOrder`

  const next = await saveBotSettings({
    ...(body.enabled !== undefined ? { [enabledKey]: body.enabled } : {}),
    ...(body.replyMode !== undefined ? { [replyModeKey]: body.replyMode } : {}),
    ...(body.autoOrder !== undefined ? { [autoOrderKey]: body.autoOrder } : {}),
    updatedById,
  })

  return next[channel]
}
