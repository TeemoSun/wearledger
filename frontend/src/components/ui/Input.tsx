import type { ComponentPropsWithRef } from 'react'
import { cn } from '@/lib/cn'

export const controlClass = 'min-h-10 w-full min-w-0 rounded-lg border border-control bg-panel px-3 py-2 text-base/5 text-ink placeholder:text-dim disabled:opacity-55 sm:text-sm'

export function Input({ type = 'text', className, autoComplete = 'off', ...props }: ComponentPropsWithRef<'input'>) {
  return <input type={type} autoComplete={autoComplete} className={cn(controlClass, className)} {...props} />
}
