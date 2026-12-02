import type { ComponentPropsWithRef } from 'react'
import { cn } from '@/lib/cn'
import { controlClass } from './Input'

export function Textarea({ className, ...props }: ComponentPropsWithRef<'textarea'>) {
  return <textarea rows={3} autoComplete="off" className={cn(controlClass, 'block resize-none leading-6', className)} {...props} />
}
