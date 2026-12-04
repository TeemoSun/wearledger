import type { ReactNode } from 'react'

export function PageHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="mb-4 flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 sm:mb-5">
      <h1 className="min-w-0 text-[1.625rem]/tight font-bold tracking-[-0.035em] wrap-anywhere sm:text-[2rem]/tight">{title}</h1>
      {children && <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1.5 sm:gap-2">{children}</div>}
    </header>
  )
}
