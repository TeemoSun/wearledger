import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

// Page title is chrome, not content: it sits one step above the sidebar labels and yields the
// first screen to the garments. Actions are real 44px controls and keep that size on every
// breakpoint; the title row grows to fit them instead of shrinking the buttons.
export function PageHeading({ title, description, children, compactMobile = false }: {
  title: string; description?: string; children?: ReactNode; compactMobile?: boolean
}) {
  return (
    <header className={cn('mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 sm:mb-4 sm:gap-x-5', compactMobile && 'max-sm:mb-2.5')}>
      <div className="min-w-0">
        <h1 className="text-[1.25rem]/tight font-bold tracking-[-0.02em] sm:text-[1.5rem]/tight">{title}</h1>
        {description && <p className={cn('mt-1 hidden text-sm/5 text-dim sm:block', !compactMobile && 'max-sm:block max-sm:text-xs/4')}>{description}</p>}
      </div>
      {children && <div className="flex min-w-0 shrink-0 items-center justify-end gap-2">{children}</div>}
    </header>
  )
}
