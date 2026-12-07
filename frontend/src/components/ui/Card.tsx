import type { ComponentPropsWithRef } from 'react'
import { cn } from '@/lib/cn'

// DESIGN.md v2: cards rest at Level 0 — 1px hairline, no shadow (Apple restraint).
export function Card({ className, ...props }: ComponentPropsWithRef<'div'>) {
  return <div className={cn('min-w-0 rounded-card border border-line bg-panel', className)} {...props} />
}
