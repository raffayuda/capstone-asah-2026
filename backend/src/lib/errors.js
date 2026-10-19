export class ApiError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }

  static badRequest(message, details) {
    return new ApiError(400, 'BAD_REQUEST', message, details)
  }

  static unauthorized(message = 'Sesi tidak valid atau telah berakhir.') {
    return new ApiError(401, 'UNAUTHORIZED', message)
  }

  static forbidden(message = 'Anda tidak memiliki akses ke sumber daya ini.') {
    return new ApiError(403, 'FORBIDDEN', message)
  }

  static notFound(message = 'Data tidak ditemukan.') {
    return new ApiError(404, 'NOT_FOUND', message)
  }

  static conflict(message, details) {
    return new ApiError(409, 'CONFLICT', message, details)
  }

  static unprocessable(message, details) {
    return new ApiError(422, 'UNPROCESSABLE_ENTITY', message, details)
  }
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: `Endpoint ${req.method} ${req.path} tidak tersedia.` },
  })
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    next(error)
    return
  }

  if (error instanceof ApiError) {
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details ? { details: error.details } : {}),
      },
    })
    return
  }

  if (error?.code === 'LIMIT_FILE_SIZE') {
    res.status(422).json({
      error: { code: 'FILE_TOO_LARGE', message: 'Ukuran berkas melebihi batas yang diizinkan.' },
    })
    return
  }

  if (error?.code === 'LIMIT_UNEXPECTED_FILE') {
    res.status(422).json({
      error: { code: 'UNEXPECTED_FILE', message: 'Field berkas tidak dikenali.' },
    })
    return
  }

  const status = error.status || 500
  const payload = {
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Terjadi kesalahan pada server.',
    },
  }

  if (process.env.NODE_ENV !== 'production' && error?.message) {
    payload.error.details = error.message
  }

  if (status >= 500) {
    console.error('[error]', req.method, req.path, error?.message)
  }

  res.status(status).json(payload)
}