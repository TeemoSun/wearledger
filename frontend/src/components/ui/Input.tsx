import type { ComponentPropsWithRef } from 'react'
import { cn } from '@/lib/cn'

export const controlClass = 'touch-target min-h-10 w-full min-w-0 rounded-xl border border-line bg-panel px-3 py-2 text-base/5 text-ink placeholder:text-dim/90 shadow-[inset_0_1px_1px_rgb(0_0_0/0.025)] transition-colors hover:border-control/75 focus:border-accent focus:outline-none focus:ring-2 focus:ring-focus/18 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus focus-visible:outline-solid aria-invalid:border-danger aria-invalid:ring-danger/15 disabled:opacity-55 contrast-more:border-control sm:text-sm'

export function Input({ type = 'text', className, autoComplete = 'off', ...props }: ComponentPropsWithRef<'input'>) {
  return <input type={type} autoComplete={autoComplete} className={cn(controlClass, className)} {...props} />
}
