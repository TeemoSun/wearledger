import type { ComponentPropsWithRef } from 'react'
import { cn } from '@/lib/cn'

const tones = {
  neutral: 'bg-subtle text-dim',
  accent: 'bg-mark text-accent-ink',
  positive: 'bg-positive-bg text-positive',
  caution: 'bg-caution-bg text-caution',
}

interface BadgeProps extends ComponentPropsWithRef<'span'> {
  tone?: keyof typeof tones
}

export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
  return <span className={cn('inline-flex items-center gap-1 rounded-badge px-2 py-0.5 text-xs leading-5 font-medium', tones[tone], className)} {...props} />
}
