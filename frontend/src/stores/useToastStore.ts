import { create } from 'zustand'

export interface ToastAction {
  label: string
  onClick: () => void
}

export interface Toast {
  id: number
  text: string
  tone: 'success' | 'error'
  action?: ToastAction
}

interface ShowOptions {
  tone?: Toast['tone']
  /** One-button undo style affordance; the toast lives longer so the action is reachable. */
  action?: ToastAction
}

interface ToastState {
  toasts: Toast[]
  dismiss: (id: number) => void
  show: (text: string, options?: ShowOptions) => void
}

let idSequence = 0
const timers = new Map<number, number>()

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  dismiss(id) {
    window.clearTimeout(timers.get(id))
    timers.delete(id)
    set(({ toasts }) => ({ toasts: toasts.filter((toast) => toast.id !== id) }))
  },
  show(text, options) {
    const id = ++idSequence
    const { toasts, dismiss } = get()
    if (toasts.length >= 2) dismiss(toasts[0].id)
    const toast: Toast = { id, text, tone: options?.tone ?? 'success', action: options?.action }
    set(({ toasts }) => ({ toasts: [...toasts, toast] }))
    // Undoable toasts stay 8s so the action is actually reachable; errors match.
    const ttl = options?.action || options?.tone === 'error' ? 8000 : 4500
    timers.set(id, window.setTimeout(() => dismiss(id), ttl))
  },
}))

export function toast(text: string, options?: Toast['tone'] | ShowOptions) {
  // Back-compat: toast(text, 'error') keeps working; objects enable actions.
  const resolved = typeof options === 'string' ? { tone: options } : options
  useToastStore.getState().show(text, resolved)
}

export function dismissToast(id: number) {
  useToastStore.getState().dismiss(id)
}
