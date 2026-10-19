import { betterAuth } from 'better-auth'
import { prismaAdapter } from 'better-auth/adapters/prisma'

import { env } from '../config/env.js'
import { prisma } from './prisma.js'

// Origin frontend yang diizinkan mengirim permintaan autentikasi. Tanpa ini,
// Better Auth menolak permintaan dari browser dengan error
// "Invalid origin" karena origin berbeda dari baseURL API.
// Pisahkan beberapa origin dengan koma pada CLIENT_ORIGIN.
const trustedOrigins = env.CLIENT_ORIGIN.split(',')
  .map((value) => value.trim())
  .filter(Boolean)

export const auth = betterAuth({
  appName: 'Depot Air Minum Tirta Mandiri',
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  trustedOrigins,
  database: prismaAdapter(prisma, { provider: 'postgresql' }),
  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
    minPasswordLength: 8,
  },
  session: {
    expiresIn: 60 * 60 * 8,
    updateAge: 60 * 60,
    cookieCache: { enabled: false },
  },
  user: {
    additionalFields: {
      username: { type: 'string', required: true },
      role: { type: 'string', required: false, defaultValue: 'STAFF', input: false },
      isActive: { type: 'boolean', required: false, defaultValue: true, input: false },
    },
  },
  advanced: {
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const user = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { isActive: true },
          })

          return user?.isActive ? undefined : false
        },
      },
    },
  },
  rateLimit: {
    enabled: env.NODE_ENV !== 'test',
    window: 60,
    max: 60,
    customRules: {
      '/sign-in/email': { window: 60, max: 10 },
    },
  },
})

export async function createInternalUser({ name, email, username, password, role }) {
  const result = await auth.api.signUpEmail({
    body: { name, email, password, username },
    asResponse: true,
  })

  if (!result.ok) {
    throw new Error(`Gagal membuat pengguna ${email}: ${result.status}`)
  }

  return prisma.user.update({
    where: { email },
    data: { role, isActive: true },
  })
}