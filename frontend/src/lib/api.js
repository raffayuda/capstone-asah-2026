const BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '')

export class ApiError extends Error {
  constructor({ code, message, details, status }) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.details = details
    this.status = status
  }
}

function buildQuery(params) {
  if (!params) return ''
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return
    search.set(key, String(value))
  })
  const query = search.toString()
  return query ? `?${query}` : ''
}

async function parseBody(response) {
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) {
    return null
  }
  try {
    return await response.json()
  } catch {
    return null
  }
}

async function request(path, { method = 'GET', body, params, signal, isFormData } = {}) {
  const headers = { Accept: 'application/json' }
  let payload

  if (isFormData) {
    payload = body
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }

  let response
  try {
    response = await fetch(`${BASE_URL}${path}${buildQuery(params)}`, {
      method,
      headers,
      body: payload,
      credentials: 'include',
      signal,
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new ApiError({
      code: 'NETWORK_ERROR',
      message: 'Tidak dapat terhubung ke server. Periksa koneksi Anda.',
      status: 0,
    })
  }

  if (response.status === 204) return null

  const data = await parseBody(response)

  if (!response.ok) {
    throw new ApiError({
      code: data?.error?.code || 'UNKNOWN_ERROR',
      message:
        data?.error?.message ||
        'Terjadi kesalahan pada server. Silakan coba lagi.',
      details: data?.error?.details,
      status: response.status,
    })
  }

  return data
}

export const api = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
  upload: (path, formData, options) =>
    request(path, {
      ...options,
      method: 'POST',
      body: formData,
      isFormData: true,
    }),
  download: async (path, { params, filename } = {}) => {
    let response
    try {
      response = await fetch(`${BASE_URL}${path}${buildQuery(params)}`, {
        credentials: 'include',
      })
    } catch {
      throw new ApiError({
        code: 'NETWORK_ERROR',
        message: 'Tidak dapat terhubung ke server. Periksa koneksi Anda.',
        status: 0,
      })
    }

    if (!response.ok) {
      const data = await parseBody(response)
      throw new ApiError({
        code: data?.error?.code || 'DOWNLOAD_FAILED',
        message: data?.error?.message || 'Gagal mengunduh berkas.',
        status: response.status,
      })
    }

    const blob = await response.blob()
    const objectUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = filename || 'unduhan'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(objectUrl)
  },
}

export function pickItems(response) {
  const data = response?.data
  if (Array.isArray(data)) return data
  if (Array.isArray(data?.items)) return data.items
  return []
}

export const endpoints = {
  signIn: '/auth/sign-in/email',
  signOut: '/auth/sign-out',
  session: '/auth/get-session',

  publicProducts: '/public/products',
  publicProfile: '/public/depot-profile',
  publicFaqs: '/public/faqs',
  publicOrderConfig: '/public/order-config',
  publicOrders: '/public/orders',

  orders: '/orders',
  ordersSummary: '/orders/summary',
  customers: '/customers',
  subscriptions: '/subscriptions',

  products: '/products',
  transactions: '/transactions',
  reportsSummary: '/reports/summary',
  reportsDaily: '/reports/daily',
  reportsWeekly: '/reports/weekly',
  reportsRange: '/reports/range',
  reportsExport: '/reports/export',
  reportsAiInsights: '/reports/ai-insights',
  depotProfile: '/depot-profile',
  faqs: '/faq',
  users: '/users',
  health: '/health',

  aiStatus: '/ai/status',
  aiChat: '/ai/chat',
  aiSettings: '/ai/settings',
  aiModels: '/ai/models',

  whatsappStatus: '/whatsapp/status',
  whatsappOrders: '/whatsapp/orders',
  whatsappMessages: '/whatsapp/messages',
  whatsappSend: '/whatsapp/send',

  publicAiStatus: '/public/ai/status',
  publicAiChat: '/public/ai/chat',
}

export function mediaUrl(path) {
  return `${BASE_URL}${path}`
}