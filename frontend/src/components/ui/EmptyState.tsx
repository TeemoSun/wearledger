import { AlertCircle, LoaderCircle, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from './Button'

export function EmptyState({ title, description, icon: Icon, children }: {
  title: string; description?: string; icon?: LucideIcon; children?: ReactNode
}) {
  return (
    <div className="grid justify-items-center gap-2 px-5 py-10 text-center sm:py-14">
      {Icon && <div className="mb-1 grid size-11 place-items-center rounded-xl bg-subtle text-accent"><Icon size={21} aria-hidden="true" /></div>}
      <p className="font-semibold">{title}</p>
      {description && <p className="max-w-md text-sm leading-6 text-dim">{description}</p>}
      {children && <div className="mt-2">{children}</div>}
    </div>
  )
}

export function LoadingState({ label = '加载中…' }: { label?: string }) {
  return <p role="status" className="flex items-center justify-center gap-2 px-4 py-12 text-sm text-dim">
    <LoaderCircle size={17} aria-hidden="true" className="motion-safe:animate-spin" />{label}
  </p>
}

export function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  // role=alert so screen readers announce the failure immediately (was role=status — v1 flaw).
  return <div role="alert"><EmptyState title="加载失败" description={message} icon={AlertCircle}>
    <Button onClick={retry}>重试</Button>
  </EmptyState></div>
}
