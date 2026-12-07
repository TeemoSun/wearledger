import { AlertCircle, CheckCircle2, X } from 'lucide-react'
import { useToastStore } from '@/stores/useToastStore'
import { Button } from './Button'

export function ToastContainer() {
  const toasts = useToastStore((state) => state.toasts)
  const dismiss = useToastStore((state) => state.dismiss)
  const pause = useToastStore((state) => state.pause)
  const resume = useToastStore((state) => state.resume)

  return (
    <div role="status" aria-live="polite" aria-relevant="additions text" className="pointer-events-none fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 flex flex-col items-end gap-2 nav:right-6 nav:bottom-6">
      {toasts.map(({ id, text, tone, action }) => {
        const Icon = tone === 'error' ? AlertCircle : CheckCircle2
        return <div key={id} className="pointer-events-auto flex w-full max-w-sm items-center gap-2 rounded-button border border-line bg-panel p-2 pl-3 shadow-float"
          onPointerEnter={() => pause(id)}
          onPointerLeave={(event) => { if (!event.currentTarget.contains(document.activeElement)) resume(id) }}
          onFocus={() => pause(id)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget) && !event.currentTarget.matches(':hover')) resume(id)
          }}>
          <Icon size={18} aria-hidden="true" className={tone === 'error' ? 'shrink-0 text-danger' : 'shrink-0 text-positive'} />
          <p className="min-w-0 flex-1 text-sm wrap-anywhere">{text}</p>
          {action && <Button size="small" variant="ghost" className="shrink-0 font-medium text-accent-ink hover:bg-mark"
            onClick={() => { action.onClick(); dismiss(id) }}>{action.label}</Button>}
          <Button size="icon" variant="ghost" onClick={() => dismiss(id)} aria-label="关闭通知"><X size={16} aria-hidden="true" /></Button>
        </div>
      })}
    </div>
  )
}
