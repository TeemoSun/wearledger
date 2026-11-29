import { create } from 'zustand'
import { ApiError, errorMessage, keepSessionFresh, login, logout, startSession, subscribeSession } from '@/api/client'
import type { User } from '@/types/api'

interface AuthState {
  user: User | null
  phase: 'loading' | 'ready' | 'error'
  error: string
  bootstrap: () => Promise<void>
  signIn: (username: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  phase: 'loading',
  error: '',
  async bootstrap() {
    set({ phase: 'loading', error: '' })
    try {
      await startSession()
      set({ phase: 'ready' })
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        set({ phase: 'ready', user: null })
      } else {
        set({ phase: 'error', error: errorMessage(error) })
      }
    }
  },
  async signIn(username, password) { await login(username, password) },
  async signOut() { await logout() },
}))

subscribeSession((session) => useAuthStore.setState((state) => ({
  user: session && state.user?.id === session.user.id && state.user.username === session.user.username
    ? state.user : session?.user ?? null,
})))

export function watchSession() {
  const refresh = () => {
    if (document.visibilityState === 'visible') void keepSessionFresh()?.catch(() => undefined)
  }
  const interval = window.setInterval(refresh, 60_000)
  document.addEventListener('visibilitychange', refresh)
  window.addEventListener('online', refresh)
  return () => {
    window.clearInterval(interval)
    document.removeEventListener('visibilitychange', refresh)
    window.removeEventListener('online', refresh)
  }
}
