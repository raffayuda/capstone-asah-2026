import axios from 'axios'

const BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '')

export const apiClient = axios.create({
  baseURL: BASE_URL,
  withCredentials: true,
  headers: {
    Accept: 'application/json',
  },
})

export class ApiError extends Error {
  constructor({ code, message, details, status }) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.details = details
    this.status = status
  }
}

export function isRequestCanceled(error) {
  return (
    axios.isCancel(error) ||
    error?.name === 'AbortError' ||
    error?.name === 'CanceledError' ||
    error?.code === 'ERR_CANCELED'
  )
}

function cleanParams(params) {
  if (!params) return undefined
  const cleaned = {}
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return
    cleaned[key] = value
  })
  return cleaned
}

async function parseErrorPayload(data) {
  if (!data) return null
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    try {
      const text = await data.text()
      return text ? JSON.parse(text) : null
    } catch {
      return null
    }
  }
  return typeof data === 'object' ? data : null
}

async function normalizeError(
  error,
  {
    defaultCode = 'UNKNOWN_ERROR',
    defaultMessage = 'Terjadi kesalahan pada server. Silakan coba lagi.',
  } = {},
) {
  if (!error?.response) {
    return new ApiError({
      code: 'NETWORK_ERROR',
      message: 'Tidak dapat terhubung ke server. Periksa koneksi Anda.',
      status: 0,
    })
  }

  const data = await parseErrorPayload(error.response.data)
  return new ApiError({
    code: data?.error?.code || defaultCode,
    message: data?.error?.message || defaultMessage,
    details: data?.error?.details,
    status: error.response.status,
  })
}

async function request(
  path,
  { method = 'GET', body, params, signal, isFormData, responseType } = {},
) {
  const headers = {}
  if (!isFormData && body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }

  try {
    const response = await apiClient.request({
      url: path,
      method,
      data: body,
      params: cleanParams(params),
      signal,
      headers,
      responseType,
    })

    if (response.status === 204) return null
    if (responseType === 'blob') return response.data
    return response.data === '' ? null : (response.data ?? null)
  } catch (error) {
    if (isRequestCanceled(error)) throw error
    throw await normalizeError(error)
  }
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
  blob: (path, options) =>
    request(path, {
      ...options,
      method: 'GET',
      responseType: 'blob',
    }),
  download: async (path, { params, filename, signal } = {}) => {
    let blob
    try {
      const response = await apiClient.get(path, {
        params: cleanParams(params),
        responseType: 'blob',
        signal,
      })
      blob = response.data
    } catch (error) {
      if (isRequestCanceled(error)) throw error
      throw await normalizeError(error, {
        defaultCode: 'DOWNLOAD_FAILED',
        defaultMessage: 'Gagal mengunduh berkas.',
      })
    }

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
  transactionsBatch: '/transactions/batch',
  transactionsParseNotes: '/transactions/parse-notes',
  reportsSummary: '/reports/summary',
  reportsDaily: '/reports/daily',
  reportsWeekly: '/reports/weekly',
  reportsRange: '/reports/range',
  reportsExport: '/reports/export',
  reportsAiInsights: '/reports/ai-insights',
  depotProfile: '/depot-profile',
  depotProfileQris: '/depot-profile/qris',
  publicQris: '/public/qris.png',
  faqs: '/faq',
  users: '/users',
  health: '/health',

  aiStatus: '/ai/status',
  aiChat: '/ai/chat',
  aiHistory: '/ai/history',
  aiRagStatus: '/ai/rag/status',
  aiRagReindex: '/ai/rag/reindex',
  aiRagDocuments: '/ai/rag/documents',
  aiSettings: '/ai/settings',
  aiModels: '/ai/models',
  mlOverview: '/ml/overview',

  whatsappStatus: '/whatsapp/status',
  whatsappSettings: '/whatsapp/settings',
  whatsappOrders: '/whatsapp/orders',
  whatsappMessages: '/whatsapp/messages',
  whatsappSend: '/whatsapp/send',

  telegramStatus: '/telegram/status',
  telegramSettings: '/telegram/settings',
  telegramMessages: '/telegram/messages',
  telegramSend: '/telegram/send',
  telegramSetWebhook: '/telegram/set-webhook',

  waterQualityOverview: '/water-quality/overview',
  waterQualityChecks: '/water-quality/checks',
  waterQualityFilters: '/water-quality/filters',

  publicAiStatus: '/public/ai/status',
  publicAiChat: '/public/ai/chat',
  publicAiHistory: '/public/ai/history',
}

export function mediaUrl(path) {
  return `${BASE_URL}${path}`
}