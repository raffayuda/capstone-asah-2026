import { PrismaPg } from '@prisma/adapter-pg'

import { env } from '../config/env.js'
import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis

function createClient() {
  const adapter = new PrismaPg({
    connectionString: env.DATABASE_URL,
    max: env.NODE_ENV === 'production' ? 10 : 4,
  })

  return new PrismaClient({
    adapter,
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  })
}

export const prisma = globalForPrisma.__prisma ?? createClient()

if (env.NODE_ENV !== 'production') {
  globalForPrisma.__prisma = prisma
}

export default prisma