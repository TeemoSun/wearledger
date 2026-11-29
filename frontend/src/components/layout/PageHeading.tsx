import type { ReactNode } from 'react'

export function PageHeading({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return (
    <header className="mb-6 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 sm:mb-8 sm:items-end sm:gap-x-5">
      <div className="min-w-0">
        <h1 className="text-[1.8rem]/tight font-bold tracking-[-0.03em] sm:text-[2.15rem]/tight">{title}</h1>
        {description && <p className="mt-2 text-sm leading-6 text-dim">{description}</p>}
      </div>
      {children}
    </header>
  )
}
