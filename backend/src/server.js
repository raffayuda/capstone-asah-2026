import { createApp } from './app.js'
import { env } from './config/env.js'

const app = createApp()

app.listen(env.PORT, () => {
  console.log(`API Depot Tirta Mandiri berjalan di http://localhost:${env.PORT}`)
  console.log('Data disimpan di PostgreSQL melalui Prisma ORM.')
})