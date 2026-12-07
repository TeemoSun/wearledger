import type { AIJob } from '@/api/ai'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/cn'
import { seasonInfo } from '@/lib/catalog'
import { date, money } from '@/lib/format'
import type { Category, Garment, ViewMode } from '@/types/api'
import { AIIntakeCard, IntakePhoto, IntakeActions, IntakeStatus } from './AIIntakeCard'
import { GarmentImage } from './GarmentImage'
import { StatusBadge } from './GarmentBadges'

interface CollectionProps {
  items: Garment[]
  aiJobs?: AIJob[]
  retryingJobs?: ReadonlySet<number>
  onRetryJob: (job: AIJob) => void
  onRemoveJob: (job: AIJob) => void
  categories: Map<number, Category>
  view: ViewMode
  currency: string
  detailHref: (id: number) => string
  preloadDetail: () => Promise<unknown>
  selection?: {
    selected: ReadonlyMap<number, Garment>
    toggle: (garment: Garment) => void
    disabled: boolean
  }
}

type Entry = { key: string; garment: Garment } | { key: string; job: AIJob }
type ViewProps = Omit<CollectionProps, 'view' | 'items' | 'aiJobs'> & { entries: Entry[] }

const ledgerRow = 'border-b border-control/55 last:border-b-0'

function Selection({ garment, selection, className }: {
  garment: Garment; selection: NonNullable<CollectionProps['selection']>; className?: string
}) {
  return <label className={cn('touch-square grid size-9 cursor-pointer place-items-center rounded-lg hover:bg-subtle has-disabled:cursor-not-allowed has-disabled:opacity-55', className)}>
    <input type="checkbox" aria-label={`选择 ${garment.name}`} className="size-4 accent-accent"
      checked={selection.selected.has(garment.id)} disabled={selection.disabled} onChange={() => selection.toggle(garment)} />
  </label>
}

function seasonText(garment: Garment) {
  return garment.seasons.length === 4 ? '四季' : (garment.seasons.map((season) => seasonInfo[season].short).join('、') || '—')
}

function PurchaseDate({ value, className }: { value: string; className?: string }) {
  return value ? <time dateTime={value} className={className}>{date(value)}</time> : <span className={className}>—</span>
}

function MobileLedger({ entries, categories, currency, detailHref, preloadDetail, selection, retryingJobs, onRetryJob, onRemoveJob }: ViewProps) {
  return <ul aria-label="衣物清单" className="rounded-card border border-line bg-panel md:hidden">
    {entries.map((entry) => {
      if ('job' in entry) return <li key={entry.key} className={cn(ledgerRow, 'grid min-h-16 grid-cols-[auto_minmax(0,1fr)] items-start gap-2 p-3')}>
        <IntakePhoto job={entry.job} compact />
        <div className="min-w-0 flex-1"><IntakeStatus job={entry.job} /></div>
        <IntakeActions job={entry.job} retrying={retryingJobs?.has(entry.job.id)} onRetry={onRetryJob} onRemove={onRemoveJob} className="col-start-2" />
      </li>
      const { garment } = entry
      return <li key={entry.key} className={cn(ledgerRow, 'p-3 has-checked:bg-mark')}>
      <div className="flex items-start gap-2">
        {selection && <Selection garment={garment} selection={selection} className="shrink-0" />}
        <div className="min-w-0 flex-1">
          <Link to={detailHref(garment.id)} onFocus={preloadDetail} onPointerEnter={preloadDetail}
            className="group flex min-h-11 min-w-0 items-center gap-2 rounded-md">
            <GarmentImage garment={garment} category={categories.get(garment.category_id)} variant="compact" className="size-10 shrink-0 rounded-md border border-line" />
            <span className="line-clamp-2 min-w-0 text-sm/5 font-semibold wrap-anywhere group-hover:text-accent">{garment.name}</span>
          </Link>
        </div>
      </div>
      <dl className="mt-2 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 px-0.5 tabular-nums">
        {[
          ['购入金额', money(garment.purchase_price_unknown ? null : garment.purchase_price, currency)],
          ['品类', categories.get(garment.category_id)?.name ?? '—'],
        ].map(([label, value]) => <div key={label} className="min-w-0">
          <dt className="text-xs text-dim">{label}</dt>
          <dd className="mt-0.5 text-sm font-semibold wrap-anywhere">{value}</dd>
        </div>)}
      </dl>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line px-0.5 pt-2 text-xs text-dim">
        <StatusBadge status={garment.status} />
        <span>{seasonText(garment)}</span>
        <PurchaseDate value={garment.purchase_date} className="ml-auto" />
      </div>
    </li>
    })}
  </ul>
}

function GarmentTable(props: ViewProps) {
  const { entries, categories, currency, detailHref, preloadDetail, selection, retryingJobs, onRetryJob, onRemoveJob } = props
  return <>
    <MobileLedger {...props} />
    <div className="hidden overflow-x-auto rounded-card border border-line bg-panel md:block" tabIndex={0} role="region" aria-label="衣物表格">
      <table className="w-full min-w-[36rem] border-collapse text-left text-sm tabular-nums">
        <caption className="sr-only">衣物清单</caption>
        <thead className="border-b border-control/55 bg-rail text-[0.6875rem]/4 text-dim">
          <tr>
            {selection && <th scope="col" className="w-11"><span className="sr-only">选择衣物</span></th>}
            <th scope="col" className="px-3 py-3">衣物</th>
            <th scope="col" className="px-2 py-3">季节</th>
            <th scope="col" className="px-2 py-3">状态</th>
            <th scope="col" className="px-2 py-3">购入日期</th>
            <th scope="col" className="px-3 py-3 text-right">购入金额</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            if ('job' in entry) return <tr key={entry.key} className={ledgerRow}>
              {selection && <td />}
              <td className="px-3 py-2.5" colSpan={4}>
                <div className="flex min-w-0 items-center gap-2.5">
                  <IntakePhoto job={entry.job} compact />
                  <IntakeStatus job={entry.job} />
                </div>
              </td>
              <td className="px-3 py-2.5 text-right">
                <IntakeActions job={entry.job} retrying={retryingJobs?.has(entry.job.id)} onRetry={onRetryJob} onRemove={onRemoveJob} />
              </td>
            </tr>
            const { garment } = entry
            const category = categories.get(garment.category_id)
            return <tr key={entry.key} className={cn(ledgerRow, 'hover:bg-canvas has-checked:bg-mark')}>
              {selection && <td className="pl-2"><Selection garment={garment} selection={selection} /></td>}
              <th scope="row" className="max-w-64 px-3 py-2.5 text-left font-normal">
                <Link to={detailHref(garment.id)} onFocus={preloadDetail} onPointerEnter={preloadDetail}
                  className="touch-target group flex items-center gap-2.5 rounded-md">
                  <GarmentImage garment={garment} category={category} variant="compact" className="size-10 shrink-0 rounded-md border border-line" />
                  <div className="min-w-0">
                    <p className="line-clamp-2 font-semibold wrap-anywhere group-hover:text-accent">{garment.name}</p>
                    {category && <p className="mt-0.5 text-xs text-dim wrap-anywhere">{category.name}</p>}
                  </div>
                </Link>
              </th>
              <td className="px-2 py-2.5 text-xs whitespace-nowrap text-dim">{seasonText(garment)}</td>
              <td className="px-2 py-2.5 whitespace-nowrap"><StatusBadge status={garment.status} /></td>
              <td className="px-2 py-2.5 whitespace-nowrap text-dim"><PurchaseDate value={garment.purchase_date} /></td>
              <td className="max-w-40 px-3 py-2.5 text-right font-semibold wrap-anywhere">{money(garment.purchase_price_unknown ? null : garment.purchase_price, currency)}</td>
            </tr>
          })}
        </tbody>
      </table>
    </div>
  </>
}

function GarmentGallery({ entries, categories, currency, detailHref, preloadDetail, selection, retryingJobs, onRetryJob, onRemoveJob }: ViewProps) {
  return <div className="grid grid-cols-2 gap-x-3.5 gap-y-5 min-[470px]:grid-cols-3 sm:gap-x-5 sm:gap-y-7 xl:grid-cols-4 2xl:grid-cols-5">
    {entries.map((entry, index) => {
      if ('job' in entry) return <AIIntakeCard key={entry.key} job={entry.job}
        retrying={retryingJobs?.has(entry.job.id)} onRetry={onRetryJob} onRemove={onRemoveJob} />
      const { garment } = entry
      const category = categories.get(garment.category_id)
      const categoryLabel = category && category.name !== garment.name ? category.name : ''
      const titleId = `garment-title-${garment.id}`
      return <article key={entry.key} className="relative flex min-w-0 flex-col overflow-hidden rounded-card border border-line bg-panel has-checked:border-accent has-checked:bg-mark">
        <Link to={detailHref(garment.id)} aria-labelledby={titleId} onFocus={preloadDetail} onPointerEnter={preloadDetail}
          className="group flex min-w-0 flex-1 flex-col rounded-card focus-visible:-outline-offset-2">
          <div className="relative">
            <GarmentImage garment={garment} category={category} decorative priority={index === 0 ? 'high' : 'auto'} />
            {garment.status !== 'active' && <span className="absolute right-2 bottom-2 rounded-badge bg-panel shadow-panel"><StatusBadge status={garment.status} /></span>}
          </div>
          <div className="flex min-w-0 flex-1 flex-col border-t border-line p-3">
            <h2 id={titleId} className="truncate text-base/6 font-medium tracking-[0.01em] text-ink group-hover:text-accent">{garment.name}</h2>
            <p className="mt-0.5 truncate text-xs/4 text-dim">
              {categoryLabel && <><span title={categoryLabel}>{categoryLabel}</span><span aria-hidden="true" className="px-1">·</span></>}
              <span>{seasonText(garment)}</span>
            </p>
            <dl className="mt-auto min-w-0 pt-2">
              <div>
                <dt className="sr-only">购入金额</dt>
                <dd className="text-base/6 font-bold tracking-[-0.01em] wrap-anywhere">{money(garment.purchase_price_unknown ? null : garment.purchase_price, currency)}</dd>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-1.5 text-xs leading-5 text-dim">
                <dt>购入日期</dt>
                <dd className="min-w-0 font-medium wrap-anywhere"><PurchaseDate value={garment.purchase_date} /></dd>
              </div>
            </dl>
          </div>
        </Link>
        {selection && <Selection garment={garment} selection={selection} className="absolute top-2 left-2 size-10 border border-line bg-panel shadow-panel has-checked:border-accent" />}
      </article>
    })}
  </div>
}

export function GarmentCollection({ view, items, aiJobs = [], ...props }: CollectionProps) {
  const current = new Map(items.map((garment) => [garment.id, garment]))
  const entries: Entry[] = []
  for (const job of aiJobs) {
    const key = 'ai-' + job.id
    if (job.status !== 'done') {
      entries.push({ key, job })
    } else if (job.garment_id !== undefined) {
      const garment = current.get(job.garment_id)
      if (garment) {
        entries.push({ key: 'garment-' + garment.id, garment })
        current.delete(garment.id)
      }
    }
  }
  for (const garment of current.values()) entries.push({ key: 'garment-' + garment.id, garment })
  return view === 'table' ? <GarmentTable {...props} entries={entries} /> : <GarmentGallery {...props} entries={entries} />
}
