import { useEffect, useState } from 'react'
import { api, errorMessage } from '@/api/client'

export function useApiData<T>(path: string, externalRevision = 0) {
  const [revision, setRevision] = useState(0)
  const generation = `${revision}:${externalRevision}`
  const [state, setState] = useState<{ path: string; generation: string; data?: T; error?: string }>()
  useEffect(() => {
    const controller = new AbortController()
    void api<T>(path, { signal: controller.signal }).then(
      (data) => { if (!controller.signal.aborted) setState({ path, generation, data }) },
      (error: unknown) => {
        if (!controller.signal.aborted) setState((previous) => ({
          path, generation, error: errorMessage(error), data: previous?.path === path ? previous.data : undefined,
        }))
      },
    )
    return () => controller.abort()
  }, [path, generation])
  return {
    data: state?.path === path ? state.data : undefined,
    error: state?.path === path && state.generation === generation ? state.error : undefined,
    loading: state?.path !== path || state.generation !== generation,
    reload: () => setRevision((value) => value + 1),
  }
}
