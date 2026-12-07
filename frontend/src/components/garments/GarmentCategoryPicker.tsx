import { Check, ChevronDown, Search } from 'lucide-react'
import { useState, type Ref } from 'react'
import { Dialog } from '@/components/ui/Dialog'
import { controlClass, Input } from '@/components/ui/Input'
import { cn } from '@/lib/cn'
import type { Category } from '@/types/api'
import { groupCategories } from './categoryOptions'

export function GarmentCategoryPicker({ categories, selected, onSelect, onClear, id, ref, disabled, invalid, describedBy }: {
  categories: Category[]
  selected?: Category
  onSelect: (category: Category) => void
  onClear?: () => void
  id: string
  ref?: Ref<HTMLButtonElement>
  disabled?: boolean
  invalid?: boolean
  describedBy?: string
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const groups = open ? groupCategories(categories.filter(({ name, group_name }) =>
    name.toLowerCase().includes(query) || group_name.includes(query))) : []

  return (
    <>
      <button id={id} ref={ref} type="button" aria-haspopup="dialog" aria-expanded={open}
        aria-label={`衣物品类，${selected?.name ?? (onClear ? '全部品类' : '选择品类')}`}
        aria-invalid={invalid} aria-describedby={describedBy} disabled={disabled}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true })
          setSearch('')
          setOpen(true)
        }}
        className={cn(controlClass, 'flex items-center justify-between gap-2 text-left', !selected && 'text-dim')}>
        <span className="truncate">{selected?.name ?? (onClear ? '全部品类' : '选择品类')}</span>
        <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-dim" />
      </button>
      {open && (
        <Dialog title="选择品类" onClose={() => setOpen(false)} bodyClassName="scroll-pt-20" priority>
          <div className="sticky top-0 z-10 border-b border-line bg-panel px-4 py-3 sm:px-6">
            <div className="relative">
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-dim" />
              <Input type="search" name="category_search" aria-label="搜索品类" placeholder="搜索品类或分组…" value={search}
                onChange={(event) => setSearch(event.target.value)} className="field-control-compact pl-9" />
            </div>
          </div>
          <div className="space-y-5 px-4 py-4 sm:px-6">
            {onClear && <button type="button" className="choice rounded-full border border-line"
              aria-pressed={!selected} onClick={() => { onClear(); setOpen(false) }}>全部品类</button>}
            {groups.map(({ group, items }) => (
              <section key={group} aria-labelledby={`${id}-${group}`}>
                <h3 id={`${id}-${group}`} className="mb-2 text-xs font-semibold text-dim">{group}</h3>
                <div className="grid grid-cols-2 gap-2">
                  {items.map((category) => {
                    const active = category.id === selected?.id
                    return (
                      <button key={category.id} type="button" aria-pressed={active}
                        onClick={() => { onSelect(category); setOpen(false) }}
                        className="flex min-h-11 min-w-0 items-center justify-between gap-1.5 rounded-lg border border-line px-3 py-2 text-left text-sm hover:bg-rail aria-pressed:border-accent/45 aria-pressed:bg-mark aria-pressed:font-semibold aria-pressed:text-accent-ink">
                        <span className="min-w-0 wrap-anywhere">{category.name}</span>
                        {active && <Check size={15} aria-hidden="true" className="shrink-0" />}
                      </button>
                    )
                  })}
                </div>
              </section>
            ))}
            {groups.length === 0 && <p role="status" className="py-4 text-sm text-dim">没有找到匹配的品类。</p>}
          </div>
        </Dialog>
      )}
    </>
  )
}
