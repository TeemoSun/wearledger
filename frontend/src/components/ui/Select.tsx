import * as Radix from '@radix-ui/react-select'
import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import type { Ref } from 'react'
import { cn } from '@/lib/cn'
import { controlClass } from './Input'

interface SelectOption {
  value: string
  label: string
}

interface SelectProps {
  value: string
  onChange: (value: string) => void
  options: (SelectOption | { group: string; options: SelectOption[] })[]
  label: string
  id?: string
  ref?: Ref<HTMLButtonElement>
  name?: string
  placeholder?: string
  className?: string
  disabled?: boolean
  required?: boolean
  invalid?: boolean
  describedBy?: string
}

export function Select({ value, onChange, options, label, id, ref, name, placeholder, className, disabled, required, invalid, describedBy }: SelectProps) {
  const selected = options.flatMap((option) => 'group' in option ? option.options : [option]).find((option) => option.value === value)
  return (
    <Radix.Root value={value} onValueChange={onChange} name={name} disabled={disabled} required={required}>
      <Radix.Trigger id={id} ref={ref} title={selected?.label} aria-label={label} aria-required={required} aria-invalid={invalid} aria-describedby={describedBy} className={cn(controlClass, 'flex items-center justify-between gap-2 text-left data-placeholder:text-dim [&>span]:truncate', className)}>
        <Radix.Value placeholder={placeholder} />
        <Radix.Icon asChild><ChevronDown aria-hidden="true" className="size-4 shrink-0 text-dim" /></Radix.Icon>
      </Radix.Trigger>
      <Radix.Portal>
        <Radix.Content position="popper" sideOffset={5} collisionPadding={12} className="z-[60] max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width) max-w-[calc(100vw-24px)] overflow-hidden rounded-input border border-line bg-panel text-ink shadow-float">
          <Radix.ScrollUpButton className="grid place-items-center py-1"><ChevronUp aria-hidden="true" size={16} /></Radix.ScrollUpButton>
          <Radix.Viewport className="p-1">
            {options.map((option) => 'group' in option
              ? <Radix.Group key={option.group}>
                  <Radix.Label className="px-3 pt-2 pb-1 text-xs font-semibold text-dim">{option.group}</Radix.Label>
                  {option.options.map((item) => <Option key={item.value} {...item} />)}
                </Radix.Group>
              : <Option key={option.value} {...option} />)}
          </Radix.Viewport>
          <Radix.ScrollDownButton className="grid place-items-center py-1"><ChevronDown aria-hidden="true" size={16} /></Radix.ScrollDownButton>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  )
}

function Option({ value, label }: SelectOption) {
  return (
    <Radix.Item value={value} className="touch-target relative flex min-h-9 cursor-default items-center rounded-md py-2 pr-8 pl-3 text-sm wrap-anywhere outline-none select-none data-highlighted:bg-mark data-highlighted:text-accent-ink data-highlighted:ring-2 data-highlighted:ring-focus data-highlighted:ring-inset data-[state=checked]:font-semibold">
      <Radix.ItemText>{label}</Radix.ItemText>
      <Radix.ItemIndicator className="absolute right-2"><Check size={16} aria-hidden="true" /></Radix.ItemIndicator>
    </Radix.Item>
  )
}
