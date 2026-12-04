import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export function PageHeading({ title, description, children, compactMobile = false }: {
  title: string; description?: string; children?: ReactNode; compactMobile?: boolean
}) {
  return (
    <header className={cn('mb-3.5 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 sm:mb-5 sm:items-end sm:gap-x-5', compactMobile && 'max-sm:mb-2 max-sm:items-center')}>
      <div className="min-w-0">
        <h1 className="text-[1.45rem]/tight font-bold tracking-[-0.03em] sm:text-[1.75rem]/tight">{title}</h1>
        {description && <p className={cn('mt-1 text-xs/5 text-dim sm:mt-1.5 sm:text-sm/6', compactMobile && 'hidden sm:block')}>{description}</p>}
      </div>
      {/* Actions sit on the title's centre line on mobile and its baseline on desktop. */}
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5 sm:gap-2">{children}</div>
    </header>
  )
}
