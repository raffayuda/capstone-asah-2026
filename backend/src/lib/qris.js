import fs from 'node:fs'
import path from 'node:path'

export function loadQrisBuffer() {
  const candidatePaths = [
    path.resolve(process.cwd(), 'storage/qris.png'),
    path.resolve(process.cwd(), 'backend/storage/qris.png'),
    path.resolve(process.cwd(), '../frontend/public/qris.png'),
    path.resolve(process.cwd(), 'frontend/public/qris.png'),
    path.resolve('storage/qris.png'),
    path.resolve('backend/storage/qris.png'),
  ]

  for (const filePath of candidatePaths) {
    if (fs.existsSync(filePath)) {
      try {
        return fs.readFileSync(filePath)
      } catch (error) {
        console.error('[qris] gagal membaca file QRIS:', filePath, error?.message)
      }
    }
  }

  return null
}
