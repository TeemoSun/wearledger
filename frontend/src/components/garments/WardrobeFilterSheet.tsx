import * as Radix from '@radix-ui/react-dialog'
import { ChevronDown, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ComponentProps } from 'react'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Select'
import { defaultSort, seasons, seasonInfo, sorts, sortLabels, statuses, statusLabels } from '@/lib/catalog'
import { cn } from '@/lib/cn'
import { number } from '@/lib/format'
import type { GarmentSort, GarmentStatus, Season } from '@/types/api'

interface WardrobeFilterSheetProps {
  season: Season | ''
  category: number
  status: GarmentStatus | ''
  sort: GarmentSort
  activeCount: number
  total?: number
  categoryOptions: ComponentProps<typeof Select>['options']
  onChange: (key: 'season' | 'category_id' | 'status' | 'sort', value: string) => void
  onReset: () => void
}

const pill = 'choice min-h-11 rounded-full border border-line px-3 text-ink aria-pressed:border-accent/40 aria-pressed:text-accent'

export function WardrobeFilterSheet({
  season, category, status, sort, activeCount, total, categoryOptions, onChange, onReset,
}: WardrobeFilterSheetProps) {
  const [open, setOpen] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)
  const categoryId = useId()

  useEffect(() => {
    if (!open) return
    const desktop = window.matchMedia('(min-width: 40rem)')
    const closeOnDesktop = () => { if (desktop.matches) setOpen(false) }
    desktop.addEventListener('change', closeOnDesktop)
    return () => desktop.removeEventListener('change', closeOnDesktop)
  }, [open])

  return (
    <Radix.Root open={open} onOpenChange={setOpen}>
      <Radix.Trigger asChild>
        <Button className={cn('h-11 shrink-0 gap-1.5 rounded-xl px-3', activeCount > 0 && 'border-accent/40 bg-mark text-accent hover:border-accent hover:bg-mark')}>
          <SlidersHorizontal size={17} aria-hidden="true" />筛选
          {activeCount > 0 && <span className="min-w-4 rounded-full bg-accent px-1 text-center text-xs/4 text-panel">{activeCount}</span>}
        </Button>
      </Radix.Trigger>
      <Radix.Portal>
        <Radix.Overlay className="fixed inset-0 z-50 bg-overlay" />
        <div className="pointer-events-none fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
          <Radix.Content aria-describedby={undefined}
            className="sheet-enter pointer-events-auto flex max-h-[85dvh] w-full max-w-md min-w-0 flex-col overflow-hidden rounded-t-2xl rounded-b-none border border-line bg-panel text-ink shadow-float sm:rounded-2xl"
            onOpenAutoFocus={(event) => {
              event.preventDefault()
              title.current?.focus({ preventScroll: true })
            }}
            onCloseAutoFocus={(event) => {
              if (window.matchMedia('(min-width: 40rem)').matches) {
                event.preventDefault()
                document.getElementById('main')?.focus({ preventScroll: true })
              }
            }}>
            <div className="shrink-0 border-b border-line">
              <div aria-hidden="true" className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-line sm:hidden" />
              <div className="flex items-center justify-between gap-3 px-4 py-1.5">
                <Radix.Title ref={title} tabIndex={-1} className="text-lg font-semibold outline-none">筛选与排序</Radix.Title>
                <Radix.Close asChild>
                  <Button variant="ghost" size="icon" aria-label="关闭筛选"><X size={19} aria-hidden="true" /></Button>
                </Radix.Close>
              </div>
            </div>
            <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-4 py-4">
              <fieldset>
                <legend className="form-label">适穿季节</legend>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className={cn(pill, 'min-w-11')} aria-pressed={!season} onClick={() => onChange('season', '')}>全部</button>
                  {seasons.map((key) => <button key={key} type="button" className={cn(pill, 'min-w-11')} aria-label={seasonInfo[key].name}
                    aria-pressed={season === key} onClick={() => onChange('season', key)}>{seasonInfo[key].short}</button>)}
                </div>
              </fieldset>
              <div>
                <label htmlFor={categoryId} className="form-label">衣物品类</label>
                <Select id={categoryId} label="衣物品类" value={category ? String(category) : 'all'}
                  options={categoryOptions} onChange={(value) => onChange('category_id', value === 'all' ? '' : value)} />
              </div>
              <fieldset>
                <legend className="form-label">衣物状态</legend>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className={pill} aria-pressed={!status} onClick={() => onChange('status', '')}>全部状态</button>
                  {statuses.map((key) => <button key={key} type="button" className={cn(pill, 'min-w-11')}
                    aria-pressed={status === key} onClick={() => onChange('status', key)}>{statusLabels[key]}</button>)}
                </div>
              </fieldset>
            </div>
            {/* Sorting is secondary to filtering: keep it collapsed unless the user opens it or has
                already picked a non-default order. */}
            <details open={sort !== defaultSort} className="shrink-0 border-t border-line px-4">
              <summary className="touch-target flex min-h-11 cursor-pointer list-none items-center justify-between py-2 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
                <span>排序方式<span className="ml-2 text-xs font-normal text-dim">{sort === defaultSort ? '最近购入' : sortLabels[sort]}</span></span>
                <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-dim transition-transform [details[open]>summary>&]:rotate-180" />
              </summary>
              <div role="group" aria-label="排序方式" className="grid grid-cols-2 gap-1.5 pb-4">
                {sorts.map((key) => <button key={key} type="button" className={pill}
                  aria-pressed={sort === key} onClick={() => onChange('sort', key)}>{sortLabels[key]}</button>)}
              </div>
            </details>
            <div className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)] gap-2 border-t border-line bg-panel px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <Button className="px-5" disabled={activeCount === 0} onClick={onReset}>重置</Button>
              <Radix.Close asChild>
                <Button variant="primary">{total === undefined ? '查看结果' : `查看 ${number(total)} 件衣物`}</Button>
              </Radix.Close>
            </div>
          </Radix.Content>
        </div>
      </Radix.Portal>
    </Radix.Root>
  )
}
