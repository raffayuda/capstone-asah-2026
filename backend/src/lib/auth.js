import { fromNodeHeaders } from 'better-auth/node'

import { auth } from './auth-config.js'
import { ApiError } from './errors.js'
import { asyncHandler } from './http.js'
import { prisma } from './prisma.js'

export async function resolveSession(req) {
  const result = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) })

  if (!result?.user) return null

  const user = await prisma.user.findUnique({ where: { id: result.user.id } })

  if (!user || !user.isActive) return null

  return { session: result.session, user }
}

export const requireAuth = asyncHandler(async (req, res, next) => {
  const session = await resolveSession(req)

  if (!session) {
    throw ApiError.unauthorized()
  }

  req.auth = session
  next()
})

export function requireRole(...roles) {
  return asyncHandler(async (req, res, next) => {
    if (!req.auth) {
      throw ApiError.unauthorized()
    }

    if (!roles.includes(req.auth.user.role)) {
      throw ApiError.forbidden()
    }

    next()
  })
}