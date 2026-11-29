import { create } from 'zustand'

export interface Toast {
  id: number
  text: string
  tone: 'success' | 'error'
}

interface ToastState {
  toasts: Toast[]
  dismiss: (id: number) => void
  show: (text: string, tone?: Toast['tone']) => void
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
  show(text, tone = 'success') {
    const id = ++idSequence
    const { toasts, dismiss } = get()
    if (toasts.length >= 2) dismiss(toasts[0].id)
    set(({ toasts }) => ({ toasts: [...toasts, { id, text, tone }] }))
    timers.set(id, window.setTimeout(() => dismiss(id), tone === 'error' ? 8000 : 4500))
  },
}))

export function toast(text: string, tone?: Toast['tone']) {
  useToastStore.getState().show(text, tone)
}
