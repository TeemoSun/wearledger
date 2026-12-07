import type { ComponentPropsWithRef } from 'react'
import { LoaderCircle } from 'lucide-react'
import { cn } from '@/lib/cn'

// DESIGN.md v2: variant carries hierarchy (Apple HIG: style, not size); geometry is M3.
// Heights: normal 40 (md.comp.button.container.height), large 56 (M3 Expressive),
// small 32 (pointer:fine dense scenes only; touch env falls back to 44 via .touch-target).
const variants = {
  primary: 'border-transparent bg-key text-key-ink hover:bg-key-hover active:bg-key-hover',
  secondary: 'border-line bg-panel text-ink hover:border-control hover:bg-subtle active:bg-[color-mix(in_srgb,var(--ink)_var(--state-pressed),var(--panel))]',
  ghost: 'border-transparent text-dim hover:bg-[color-mix(in_srgb,var(--ink)_var(--state-hover),transparent)] hover:text-ink active:bg-[color-mix(in_srgb,var(--ink)_var(--state-pressed),transparent)]',
  danger: 'border-transparent bg-danger-bg text-danger hover:border-danger active:border-danger',
}

const sizes = {
  normal: 'min-h-10 px-4 py-2',
  large: 'min-h-14 px-5',
  small: 'min-h-8 px-3 py-1.5',
  icon: 'touch-square size-10 shrink-0',
}

export function buttonClass(variant: keyof typeof variants = 'secondary', size: keyof typeof sizes = 'normal', className?: string) {
  return cn('touch-target inline-flex items-center justify-center gap-2 rounded-button border text-sm leading-5 font-medium disabled:cursor-not-allowed disabled:opacity-55',
    variants[variant], sizes[size], className)
}

interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: keyof typeof variants
  size?: keyof typeof sizes
  busy?: boolean
}

export function Button({ variant, size, className, busy, disabled, children, type = 'button', ...props }: ButtonProps) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} aria-busy={busy || undefined} disabled={disabled || busy} {...props}>
      {busy && <LoaderCircle aria-hidden="true" className="size-4 shrink-0 motion-safe:animate-spin" />}
      {children}
    </button>
  )
}
