import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, errorMessage } from '@/api/client'

export function useApiData<T>(path: string, externalRevision = 0, retention: 'same-query' | 'previous-query' = 'same-query',
  pollWhile?: (data: T) => boolean) {
  const [revision, setRevision] = useState(0)
  const request = useMemo(() => ({ path }), [path, revision, externalRevision])
  const reload = useCallback(() => setRevision((value) => value + 1), [])
  const [result, setResult] = useState<{ path: string; data: T }>()
  const [settled, setSettled] = useState<{ request: typeof request; error?: string }>()
  useEffect(() => {
    const controller = new AbortController()
    let timer: number | undefined
    async function fetchData(background = false) {
      try {
        const data = await api<T>(request.path, { signal: controller.signal })
        if (controller.signal.aborted) return
        setResult({ path: request.path, data })
        setSettled({ request })
        if (pollWhile?.(data)) timer = window.setTimeout(() => void fetchData(true), 1500)
      } catch (error) {
        if (controller.signal.aborted) return
        if (background) timer = window.setTimeout(() => void fetchData(true), 5000)
        else setSettled({ request, error: errorMessage(error) })
      }
    }
    void fetchData()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [request, pollWhile])
  const loading = settled?.request !== request
  return {
    data: retention === 'previous-query' || result?.path === path ? result?.data : undefined,
    stale: result !== undefined && result.path !== path,
    error: loading ? undefined : settled.error,
    loading,
    reload,
  }
}
