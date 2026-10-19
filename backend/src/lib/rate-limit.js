/**
 * Rate limiter in-memory sederhana (sliding window) untuk endpoint publik,
 * mis. chatbot. Tanpa dependency tambahan.
 *
 * Catatan: penyimpanan per-proses. Untuk deployment multi-instance, ganti
 * dengan store bersama (Redis) bila diperlukan.
 */

const buckets = new Map()

export function rateLimit({ limit = 20, windowMs = 60_000, keyGenerator } = {}) {
  return function limiter(req, res, next) {
    const key = keyGenerator ? keyGenerator(req) : req.ip || 'unknown'
    const now = Date.now()

    const hits = (buckets.get(key) ?? []).filter((timestamp) => now - timestamp < windowMs)

    if (hits.length >= limit) {
      buckets.set(key, hits)
      res.status(429).json({
        error: {
          code: 'TOO_MANY_REQUESTS',
          message: 'Terlalu banyak permintaan. Silakan coba lagi beberapa saat lagi.',
        },
      })
      return
    }

    hits.push(now)
    buckets.set(key, hits)

    if (buckets.size > 5000) {
      for (const [bucketKey, timestamps] of buckets) {
        const alive = timestamps.filter((timestamp) => now - timestamp < windowMs)
        if (alive.length === 0) buckets.delete(bucketKey)
        else buckets.set(bucketKey, alive)
      }
    }

    next()
  }
}
