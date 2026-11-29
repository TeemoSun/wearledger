import type { ApiProblem, AuthResponse } from '@/types/api'

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message)
    this.name = 'ApiError'
  }
}

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS'])
const lockName = 'wearledger-auth'
let session: AuthResponse | null = null
let revision = 0
let renewedAt = 0
let refreshInFlight: Promise<AuthResponse> | undefined
let onSessionChange: ((session: AuthResponse | null) => void) | undefined

export function subscribeSession(listener: (session: AuthResponse | null) => void) {
  onSessionChange = listener
}

function setSession(next: AuthResponse | null, renewed = false) {
  session = next
  revision++
  if (renewed || !next) renewedAt = next ? Date.now() : 0
  onSessionChange?.(next)
}

async function transport(path: string, init: RequestInit = {}) {
  const method = (init.method ?? 'GET').toUpperCase()
  const headers = new Headers(init.headers)
  if (!safeMethods.has(method) && session) headers.set('X-CSRF-Token', session.csrfToken)
  let response: Response
  try {
    response = await fetch('/api' + path, { ...init, headers, credentials: 'include' })
  } catch (error) {
    if (init.signal?.aborted) throw error
    throw new ApiError(0, '无法连接服务器，请检查网络后重试')
  }
  if (!response.ok) {
    const problem: Partial<ApiProblem> | null = await response.json().catch(() => null)
    throw new ApiError(response.status, typeof problem?.error === 'string'
      ? problem.error
      : `请求失败（${response.status}），请重试`)
  }
  return response
}

async function authRequest(path: string, init?: RequestInit): Promise<AuthResponse> {
  return (await transport('/auth/' + path, init)).json()
}

async function withSessionLock<T>(run: () => Promise<T>): Promise<T> {
  // The browser shares the rotating refresh cookie across tabs.
  return navigator.locks ? await navigator.locks.request(lockName, run) : run()
}

export function refreshSession(): Promise<AuthResponse> {
  if (refreshInFlight) return refreshInFlight
  const previousRevision = revision
  refreshInFlight = withSessionLock(async () => {
    if (revision !== previousRevision && session) return session
    try {
      const next = await authRequest('refresh', { method: 'POST' })
      setSession(next, true)
      return next
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error
      // A different tab may have just rotated the cookie.
      try {
        const current = await authRequest('me')
        setSession(current)
        return current
      } catch (meError) {
        if (meError instanceof ApiError && meError.status === 401) setSession(null)
        throw meError
      }
    }
  }).finally(() => { refreshInFlight = undefined })
  return refreshInFlight
}

export async function startSession() {
  try {
    return await refreshSession()
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) throw error
    const current = await authRequest('me')
    setSession(current)
    return current
  }
}

export async function login(username: string, password: string) {
  return withSessionLock(async () => {
    const next = await authRequest('login', json('POST', { username, password }))
    setSession(next, true)
    return next
  })
}

export async function logout() {
  await refreshInFlight?.catch(() => undefined)
  await withSessionLock(async () => {
    await transport('/auth/logout', { method: 'POST' })
    setSession(null)
  })
}

export function keepSessionFresh() {
  if (!session || Date.now() - renewedAt < 10 * 60 * 1000) return
  return refreshSession()
}

export async function apiResponse(path: string, init: RequestInit = {}): Promise<Response> {
  const previousRevision = revision
  try {
    return await transport(path, init)
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401 || init.signal?.aborted) throw error
    if (revision === previousRevision) await refreshSession()
    if (!session) throw error
    return transport(path, init)
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiResponse(path, init)
  return response.status === 204 ? undefined as T : response.json()
}

export function json(method: 'POST' | 'PUT' | 'PATCH', body: unknown): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
}

export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : '操作失败，请重试'
}
