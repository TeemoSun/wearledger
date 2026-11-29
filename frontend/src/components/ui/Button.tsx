import type { ComponentPropsWithRef } from 'react'
import { LoaderCircle } from 'lucide-react'
import { cn } from '@/lib/cn'

const variants = {
  primary: 'border-transparent bg-key text-key-ink hover:bg-key-hover',
  secondary: 'border-line bg-panel text-ink shadow-panel hover:border-control hover:bg-subtle',
  ghost: 'border-transparent text-dim hover:bg-subtle hover:text-ink',
  danger: 'border-transparent bg-danger-bg text-danger hover:border-danger',
}

const sizes = {
  normal: 'min-h-10 px-3.5 py-2',
  small: 'min-h-9 px-2.5 py-1.5',
  icon: 'touch-square size-10 shrink-0',
}

export function buttonClass(variant: keyof typeof variants = 'secondary', size: keyof typeof sizes = 'normal', className?: string) {
  return cn('touch-target inline-flex items-center justify-center gap-2 rounded-lg border text-sm leading-5 font-semibold disabled:cursor-not-allowed disabled:opacity-55',
    variants[variant], sizes[size], className)
}

interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: keyof typeof variants
  size?: keyof typeof sizes
  busy?: boolean
}

export function Button({ variant, size, className, busy, disabled, children, type = 'button', ...props }: ButtonProps) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} disabled={disabled || busy} {...props}>
      {busy && <LoaderCircle aria-hidden="true" className="size-4 shrink-0 motion-safe:animate-spin" />}
      {children}
    </button>
  )
}
