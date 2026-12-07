import type { ComponentPropsWithRef } from 'react'
import { cn } from '@/lib/cn'

export const controlClass = 'field-control touch-target w-full min-w-0 rounded-input border border-control bg-panel px-3 py-2 text-ink placeholder:text-dim transition-colors hover:border-ink focus:border-accent aria-invalid:border-danger disabled:opacity-55'

export function Input({ type = 'text', className, autoComplete = 'off', ...props }: ComponentPropsWithRef<'input'>) {
  return <input type={type} autoComplete={autoComplete} className={cn(controlClass, className)} {...props} />
}
