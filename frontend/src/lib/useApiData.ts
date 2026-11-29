import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, errorMessage } from '@/api/client'

export function useApiData<T>(path: string, externalRevision = 0, retention: 'same-query' | 'previous-query' = 'same-query') {
  const [revision, setRevision] = useState(0)
  const request = useMemo(() => ({ path }), [path, revision, externalRevision])
  const reload = useCallback(() => setRevision((value) => value + 1), [])
  const [result, setResult] = useState<{ path: string; data: T }>()
  const [settled, setSettled] = useState<{ request: typeof request; error?: string }>()
  useEffect(() => {
    const controller = new AbortController()
    void api<T>(request.path, { signal: controller.signal }).then(
      (data) => {
        if (controller.signal.aborted) return
        setResult({ path: request.path, data })
        setSettled({ request })
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setSettled({ request, error: errorMessage(error) })
      },
    )
    return () => controller.abort()
  }, [request])
  const loading = settled?.request !== request
  return {
    data: retention === 'previous-query' || result?.path === path ? result?.data : undefined,
    stale: result !== undefined && result.path !== path,
    error: loading ? undefined : settled.error,
    loading,
    reload,
  }
}
