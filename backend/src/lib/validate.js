import { ApiError } from './errors.js'

export function validate(schema, source = 'body') {
  return function validationMiddleware(req, res, next) {
    const result = schema.safeParse(req[source])

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || source,
        message: issue.message,
      }))

      next(ApiError.badRequest('Data yang dikirim tidak valid.', details))
      return
    }

    req[source] = result.data
    next()
  }
}