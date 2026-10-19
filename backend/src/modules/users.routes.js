import { Router } from 'express'
import { hashPassword } from 'better-auth/crypto'
import { z } from 'zod'

import { requireAuth, requireRole } from '../lib/auth.js'
import { createInternalUser } from '../lib/auth-config.js'
import { ApiError } from '../lib/errors.js'
import { asyncHandler } from '../lib/http.js'
import { prisma } from '../lib/prisma.js'
import { validate } from '../lib/validate.js'

const router = Router()

const createSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email().max(120),
  username: z
    .string()
    .min(3)
    .max(40)
    .regex(/^[a-z0-9._-]+$/i, 'Username tidak valid.'),
  password: z.string().min(8).max(128),
  role: z.enum(['OWNER', 'STAFF']),
})

const patchSchema = z
  .object({
    name: z.string().min(2).max(80).optional(),
    role: z.enum(['OWNER', 'STAFF']).optional(),
    isActive: z.boolean().optional(),
    password: z.string().min(8).max(128).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Tidak ada perubahan yang dikirim.',
  })

const publicSelect = {
  id: true,
  name: true,
  email: true,
  username: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
}

router.use(requireAuth, requireRole('OWNER'))

router.get(
  '/users',
  asyncHandler(async (req, res) => {
    const items = await prisma.user.findMany({
      select: publicSelect,
      orderBy: { createdAt: 'asc' },
    })

    res.json({ data: { items, total: items.length } })
  }),
)

router.post(
  '/users',
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const email = req.body.email.trim().toLowerCase()
    const username = req.body.username.trim().toLowerCase()

    const existing = await prisma.user.findFirst({
      where: { OR: [{ email }, { username }] },
      select: { email: true, username: true },
    })

    if (existing) {
      throw ApiError.conflict('Email atau username sudah digunakan.')
    }

    const user = await createInternalUser({
      name: req.body.name.trim(),
      email,
      username,
      password: req.body.password,
      role: req.body.role,
    })

    res.status(201).json({ data: user })
  }),
)

router.patch(
  '/users/:id',
  validate(patchSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.user.findUnique({ where: { id: req.params.id } })

    if (!existing) {
      throw ApiError.notFound('Pengguna tidak ditemukan.')
    }

    if (existing.id === req.auth.user.id && req.body.isActive === false) {
      throw ApiError.badRequest('Anda tidak dapat menonaktifkan akun Anda sendiri.')
    }

    const user = await prisma.user.update({
      where: { id: existing.id },
      data: {
        ...(req.body.name !== undefined ? { name: req.body.name.trim() } : {}),
        ...(req.body.role !== undefined ? { role: req.body.role } : {}),
        ...(req.body.isActive !== undefined ? { isActive: req.body.isActive } : {}),
      },
      select: publicSelect,
    })

    if (req.body.password) {
      const account = await prisma.account.findFirst({
        where: { userId: existing.id, providerId: 'credential' },
      })

      if (account) {
        await prisma.account.update({
          where: { id: account.id },
          data: { password: await hashPassword(req.body.password) },
        })
      }
    }

    res.json({ data: user })
  }),
)

export default router