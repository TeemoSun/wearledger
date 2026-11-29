import type { ComponentPropsWithRef } from 'react'
import { cn } from '@/lib/cn'

export function Card({ className, ...props }: ComponentPropsWithRef<'div'>) {
  return <div className={cn('min-w-0 rounded-xl border border-line bg-panel shadow-panel', className)} {...props} />
}
