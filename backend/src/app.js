import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'

import { env } from './config/env.js'
import { authHandler } from './lib/auth-handler.js'
import { errorHandler, notFoundHandler } from './lib/errors.js'
import { isAllowedCorsOrigin } from './lib/origin.js'
import aiRoutes from './modules/ai.routes.js'
import depotProfileRoutes from './modules/depot-profile.routes.js'
import faqRoutes from './modules/faq.routes.js'
import ordersRoutes from './modules/orders.routes.js'
import productsRoutes from './modules/products.routes.js'
import publicRoutes from './modules/public.routes.js'
import reportsRoutes from './modules/reports.routes.js'
import telegramRoutes from './modules/telegram.routes.js'
import transactionsRoutes from './modules/transactions.routes.js'
import usersRoutes from './modules/users.routes.js'
import waterQualityRoutes from './modules/water-quality.routes.js'
import whatsappRoutes from './modules/whatsapp.routes.js'

export function createApp() {
  const app = express()

  app.set('trust proxy', 1)
  app.use(helmet())
  app.use(
    cors({
      origin: (origin, callback) => {
        callback(null, isAllowedCorsOrigin(origin))
      },
      credentials: true,
    }),
  )
  app.use(
    express.json({
      limit: '256kb',
      // Raw body dibutuhkan untuk verifikasi signature webhook (Svix).
      verify: (req, res, buffer) => {
        req.rawBody = buffer
      },
    }),
  )
  app.use(cookieParser())

  app.get('/api/health', (req, res) => {
    res.json({
      data: {
        status: 'ok',
        environment: env.NODE_ENV,
        auth: 'better-auth',
        timestamp: new Date().toISOString(),
      },
    })
  })

  app.all('/api/auth/*', authHandler)

  app.use('/api/public', publicRoutes)
  app.use('/api', aiRoutes)
  app.use('/api', whatsappRoutes)
  app.use('/api', telegramRoutes)
  app.use('/api', waterQualityRoutes)
  app.use('/api', ordersRoutes)
  app.use('/api', productsRoutes)
  app.use('/api', transactionsRoutes)
  app.use('/api', reportsRoutes)
  app.use('/api', depotProfileRoutes)
  app.use('/api', faqRoutes)
  app.use('/api', usersRoutes)

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}

export default createApp