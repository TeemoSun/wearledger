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
let sessionEpoch = 0
let revision = 0
let renewedAt = 0
let reauthRequired = false
let refreshInFlight: Promise<AuthResponse> | undefined
let logoutInFlight: Promise<void> | undefined
let onSessionChange: ((session: AuthResponse | null, reauthRequired: boolean) => void) | undefined
const sessionEnded = () => new ApiError(401, '会话已结束，请重新登录')

export function subscribeSession(listener: (session: AuthResponse | null, reauthRequired: boolean) => void) {
  onSessionChange = listener
}

function setSession(next: AuthResponse | null, renewed = false) {
  session = next
  reauthRequired = false
  revision++
  if (renewed || !next) renewedAt = next ? Date.now() : 0
  onSessionChange?.(next, false)
}

function requireCurrentSession(epoch: number) {
  if (epoch !== sessionEpoch || logoutInFlight) throw sessionEnded()
}

export function clearExpiredSession() {
  sessionEpoch++
  setSession(null)
}

async function transport(path: string, init: RequestInit = {}) {
  const method = (init.method ?? 'GET').toUpperCase()
  const headers = new Headers(init.headers)
  if (!safeMethods.has(method) && session && !headers.has('X-CSRF-Token')) headers.set('X-CSRF-Token', session.csrfToken)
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
  const epoch = sessionEpoch
  if (logoutInFlight || reauthRequired) return Promise.reject(sessionEnded())
  if (refreshInFlight) return refreshInFlight
  const previousRevision = revision
  refreshInFlight = withSessionLock(async () => {
    requireCurrentSession(epoch)
    if (revision !== previousRevision && session) return session
    let next: AuthResponse
    let renewed = true
    try {
      next = await authRequest('refresh', { method: 'POST' })
    } catch (error) {
      requireCurrentSession(epoch)
      if (!(error instanceof ApiError) || error.status !== 401) throw error
      // A different tab may have just rotated the cookie.
      try {
        next = await authRequest('me')
        renewed = false
      } catch (meError) {
        requireCurrentSession(epoch)
        if (meError instanceof ApiError && meError.status === 401 && session) {
          reauthRequired = true
          onSessionChange?.(session, true)
        }
        throw meError
      }
    }
    requireCurrentSession(epoch)
    setSession(next, renewed)
    return next
  }).finally(() => { refreshInFlight = undefined })
  return refreshInFlight
}

export async function startSession() {
  const epoch = sessionEpoch
  requireCurrentSession(epoch)
  let current: AuthResponse
  try {
    current = await authRequest('me')
  } catch (error) {
    requireCurrentSession(epoch)
    if (error instanceof ApiError && error.status === 401) return refreshSession()
    throw error
  }
  requireCurrentSession(epoch)
  setSession(current, true)
  return current
}

export async function login(username: string, password: string) {
  const epoch = sessionEpoch
  requireCurrentSession(epoch)
  return withSessionLock(async () => {
    requireCurrentSession(epoch)
    const next = await authRequest('login', json('POST', { username, password }))
    requireCurrentSession(epoch)
    setSession(next, true)
    return next
  })
}

export function logout() {
  if (logoutInFlight) return logoutInFlight
  sessionEpoch++
  logoutInFlight = (async () => {
    await refreshInFlight?.catch(() => undefined)
    await withSessionLock(async () => {
      try {
        try {
          await transport('/auth/logout', { method: 'POST' })
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 403) throw error
          // An auth request may have set cookies while logout was waiting for the lock.
          const current = await authRequest('me').catch(() => { throw error })
          await transport('/auth/logout', { method: 'POST', headers: { 'X-CSRF-Token': current.csrfToken } })
        }
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error
      }
      setSession(null)
    })
  })().finally(() => { logoutInFlight = undefined })
  return logoutInFlight
}

export function keepSessionFresh() {
  if (!session || reauthRequired || logoutInFlight || Date.now() - renewedAt < 10 * 60 * 1000) return
  return refreshSession()
}

export async function apiResponse(path: string, init: RequestInit = {}): Promise<Response> {
  const epoch = sessionEpoch
  requireCurrentSession(epoch)
  if (reauthRequired) throw sessionEnded()
  const previousRevision = revision
  try {
    return await transport(path, init)
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401 || init.signal?.aborted) throw error
    requireCurrentSession(epoch)
    if (revision === previousRevision && !reauthRequired) await refreshSession()
    requireCurrentSession(epoch)
    if (!session || reauthRequired || init.signal?.aborted) throw error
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
