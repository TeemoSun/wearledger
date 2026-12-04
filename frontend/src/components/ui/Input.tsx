import type { ComponentPropsWithRef } from 'react'
import { cn } from '@/lib/cn'

// DESIGN.md v2: radius 8px (M3 input), placeholder contrast >= 4.5:1 (full --dim, no /80),
// mobile font >= 16px to prevent iOS Safari zoom (kept: text-base/5 sm:text-sm).
export const controlClass = 'touch-target min-h-10 w-full min-w-0 rounded-lg border border-line bg-panel px-3 py-2 text-base/5 text-ink placeholder:text-dim transition-colors hover:border-control/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-focus/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus focus-visible:outline-solid aria-invalid:border-danger aria-invalid:ring-danger/15 disabled:opacity-55 contrast-more:border-control sm:text-sm'

export function Input({ type = 'text', className, autoComplete = 'off', ...props }: ComponentPropsWithRef<'input'>) {
  return <input type={type} autoComplete={autoComplete} className={cn(controlClass, className)} {...props} />
}
