import { create } from 'zustand'
import { api, errorMessage, json } from '@/api/client'
import type { Preferences, PreferencesInput } from '@/types/api'

export type Theme = 'light' | 'dark' | 'system'
const themeKey = 'wearledger-theme'
const mediaQuery = '(prefers-color-scheme: dark)'

function parseTheme(value: string | null): Theme {
  return value === 'light' || value === 'dark' ? value : 'system'
}

function readTheme() {
  try { return parseTheme(localStorage.getItem(themeKey)) } catch { return 'system' }
}

function applyTheme(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'system' && matchMedia(mediaQuery).matches)
  document.documentElement.classList.toggle('dark', dark)
  const canvas = getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim()
  if (canvas) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', canvas)
}

interface PrefsState {
  preferences: Preferences | null
  loadError: string
  theme: Theme
  setTheme: (theme: Theme) => void
  load: (signal: AbortSignal) => Promise<void>
  save: (input: PreferencesInput) => Promise<void>
}

export const usePrefsStore = create<PrefsState>((set) => ({
  preferences: null,
  loadError: '',
  theme: readTheme(),
  setTheme(theme) {
    try { localStorage.setItem(themeKey, theme) } catch { /* Continue with the in-memory theme. */ }
    applyTheme(theme)
    set({ theme })
  },
  async load(signal) {
    set({ loadError: '' })
    try {
      const preferences = await api<Preferences>('/preferences', { signal })
      if (!signal.aborted) set({ preferences })
    } catch (error) {
      if (!signal.aborted) set({ loadError: errorMessage(error) })
    }
  },
  async save(input) {
    set({ preferences: await api<Preferences>('/preferences', json('PUT', input)) })
  },
}))

export function watchTheme() {
  const media = matchMedia(mediaQuery)
  const sync = () => applyTheme(usePrefsStore.getState().theme)
  const storage = (event: StorageEvent) => {
    if (event.key !== themeKey && event.key !== null) return
    const theme = parseTheme(event.newValue)
    usePrefsStore.setState({ theme })
    applyTheme(theme)
  }
  sync()
  media.addEventListener('change', sync)
  window.addEventListener('storage', storage)
  return () => {
    media.removeEventListener('change', sync)
    window.removeEventListener('storage', storage)
  }
}
