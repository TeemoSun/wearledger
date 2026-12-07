import * as Radix from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { Button } from './Button'

interface DialogProps {
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  onClose?: () => void
  size?: 'small' | 'normal' | 'large'
  busy?: boolean
  role?: 'dialog' | 'alertdialog'
  priority?: boolean
  className?: string
  bodyClassName?: string
}

const sizes = { small: 'max-w-md', normal: 'max-w-2xl', large: 'max-w-4xl' }

export function Dialog({ title, description, children, footer, onClose, size = 'normal', busy, role = 'dialog', priority = false, className, bodyClassName }: DialogProps) {
  const returnFocus = useRef<HTMLElement | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const layer = priority ? 'z-[80]' : 'z-50'
  const sheet = size !== 'small'

  return (
    <Radix.Root open onOpenChange={(open) => { if (!open && !busy) onClose?.() }}>
      <Radix.Portal>
        <Radix.Overlay className={cn('fixed inset-0 bg-overlay', layer)} />
        <div className={cn('pointer-events-none fixed inset-0 flex items-center justify-center px-3 py-[max(0.75rem,env(safe-area-inset-top),env(safe-area-inset-bottom))] sm:p-6', sheet && 'max-sm:items-end max-sm:px-0 max-sm:pt-[max(1.5rem,env(safe-area-inset-top))] max-sm:pb-0', layer)}>
          <Radix.Content
            role={role}
            aria-busy={busy}
            className={cn('dialog-enter pointer-events-auto flex max-h-full w-full min-w-0 flex-col overflow-hidden rounded-sheet border border-line bg-panel shadow-float', sizes[size], sheet && 'dialog-sheet max-sm:max-h-[min(100%,92dvh)] max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0', !footer && sheet && 'max-sm:pb-[env(safe-area-inset-bottom)]', className)}
            {...(!description ? { 'aria-describedby': undefined } : {})}
            onEscapeKeyDown={(event) => { if (!onClose || busy) event.preventDefault() }}
            onInteractOutside={(event) => { if (!onClose || busy) event.preventDefault() }}
            onOpenAutoFocus={(event) => {
              const active = document.activeElement
              returnFocus.current = active instanceof HTMLElement && active !== document.body ? active : null
              event.preventDefault()
              heading.current?.focus({ preventScroll: true })
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              if (returnFocus.current?.isConnected) {
                returnFocus.current.focus()
                if (document.activeElement === returnFocus.current) return
              }
              document.getElementById('main')?.focus({ preventScroll: true })
            }}
          >
            {sheet && <div aria-hidden="true" className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-control/35 sm:hidden" />}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line/80 bg-panel px-4 pt-4 pb-3 sm:px-6 sm:pt-5 sm:pb-4">
              <div className="min-w-0">
                <Radix.Title ref={heading} tabIndex={-1} className="line-clamp-2 text-lg leading-7 font-bold tracking-[-0.01em] wrap-anywhere outline-none sm:text-[1.375rem]">{title}</Radix.Title>
                {description && <Radix.Description className="mt-1 text-sm leading-6 wrap-anywhere text-dim">{description}</Radix.Description>}
              </div>
              {onClose && <Radix.Close asChild>
                <Button variant="ghost" size="icon" disabled={busy} aria-label="关闭窗口"><X size={18} aria-hidden="true" /></Button>
              </Radix.Close>}
            </div>
            <div className={cn('min-h-0 grow overflow-y-auto overscroll-contain scroll-py-3', bodyClassName)}>
              {children}
            </div>
            {footer && <div className="shrink-0 border-t border-line/80 bg-panel px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-6">
              {footer}
            </div>}
          </Radix.Content>
        </div>
      </Radix.Portal>
    </Radix.Root>
  )
}
