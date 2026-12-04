import type { ReactNode } from 'react'

// M3 typescale: headline-small 24/32 on desktop, title-large 22/28 on compact widths.
export function PageHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="mb-4 flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 sm:mb-5">
      <h1 className="min-w-0 text-[1.375rem]/7 font-bold tracking-[-0.01em] wrap-anywhere sm:text-2xl/8 sm:tracking-normal">{title}</h1>
      {children && <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1.5 sm:gap-2">{children}</div>}
    </header>
  )
}
