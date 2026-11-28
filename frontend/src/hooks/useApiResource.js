import { useCallback, useEffect, useRef, useState } from 'react'

import { ApiError, isRequestCanceled } from '@/lib/api'

function toApiError(caught) {
  if (caught instanceof ApiError) return caught
  return new ApiError({
    code: 'UNKNOWN_ERROR',
    message: 'Terjadi kesalahan yang tidak diketahui.',
    status: 0,
  })
}

export function useApiResource(fetcher, deps = [], { enabled = true } = {}) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState(null)
  const fetcherRef = useRef(fetcher)

  useEffect(() => {
    fetcherRef.current = fetcher
  })

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)

    try {
      const result = await fetcherRef.current({ signal: new AbortController().signal })
      setData(result)
      return result
    } catch (caught) {
      setError(toApiError(caught))
      return undefined
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!enabled) return

    const controller = new AbortController()
    let active = true

    fetcherRef
      .current({ signal: controller.signal })
      .then((result) => {
        if (!active) return
        setData(result)
        setError(null)
      })
      .catch((caught) => {
        if (!active || isRequestCanceled(caught)) return
        setError(toApiError(caught))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled])

  return {
    data,
    loading: enabled ? loading : false,
    error,
    reload,
    setData,
  }
}