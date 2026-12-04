import type { AIJob } from '@/api/ai'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { seasonInfo } from '@/lib/catalog'
import { date, money, number } from '@/lib/format'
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
  wear: (garment: Garment) => void
  wearDisabled: boolean
  pending: ReadonlySet<number>
  selection?: {
    selected: ReadonlyMap<number, Garment>
    toggle: (garment: Garment) => void
    disabled: boolean
  }
}

type Entry = { key: string; garment: Garment } | { key: string; job: AIJob }
type ViewProps = Omit<CollectionProps, 'view' | 'items' | 'aiJobs'> & { entries: Entry[] }

function Selection({ garment, selection, className }: {
  garment: Garment; selection: NonNullable<CollectionProps['selection']>; className?: string
}) {
  return <label className={cn('touch-square grid size-9 cursor-pointer place-items-center rounded-lg hover:bg-subtle has-disabled:cursor-not-allowed has-disabled:opacity-55', className)}>
    <input type="checkbox" aria-label={`选择 ${garment.name}`} className="size-4 accent-accent"
      checked={selection.selected.has(garment.id)} disabled={selection.disabled} onChange={() => selection.toggle(garment)} />
  </label>
}

function QuickWear({ garment, pending, wear, disabled, size = 'label', className }: {
  garment: Garment; pending: boolean; wear: CollectionProps['wear']; disabled: boolean; size?: 'label' | 'compact'; className?: string
}) {
  // "title" gives first-time users the meaning of the bare "+1" on hover / long-press.
  return <Button size={size === 'compact' ? 'icon' : 'small'} onClick={() => wear(garment)} busy={pending} disabled={disabled}
    aria-label={pending ? `记录中…（${garment.name}）` : `今天穿过 +1（${garment.name}）`}
    title={pending ? undefined : '今天穿过这件，记录一次'}
    className={cn('shrink-0 text-accent', className)}>
    {size === 'compact' ? !pending && '+1' : pending ? '记录中…' : '今天穿过 +1'}
  </Button>
}

function seasonText(garment: Garment) {
  return garment.seasons.length === 4 ? '四季' : (garment.seasons.map((season) => seasonInfo[season].short).join('、') || '—')
}

function MobileLedger({ entries, categories, currency, detailHref, preloadDetail, wear, wearDisabled, pending, selection, retryingJobs, onRetryJob, onRemoveJob }: ViewProps) {
  return <ul aria-label="衣物清单" className="rounded-xl border border-line bg-panel shadow-panel md:hidden">
    {entries.map((entry) => {
      if ('job' in entry) return <li key={entry.key} className="data-row grid min-h-16 grid-cols-[auto_minmax(0,1fr)] items-start gap-2 px-2.5 py-2.5">
        <IntakePhoto job={entry.job} compact />
        <div className="min-w-0 flex-1"><IntakeStatus job={entry.job} /></div>
        <IntakeActions job={entry.job} retrying={retryingJobs?.has(entry.job.id)} onRetry={onRetryJob} onRemove={onRemoveJob} className="col-start-2" />
      </li>
      const { garment } = entry
      return <li key={entry.key} className="data-row px-2.5 py-2.5 has-checked:bg-mark">
      <div className="flex items-start gap-2">
        {selection && <Selection garment={garment} selection={selection} className="shrink-0" />}
        <div className="min-w-0 flex-1">
          <Link to={detailHref(garment.id)} onFocus={preloadDetail} onPointerEnter={preloadDetail}
            className="group flex min-h-11 min-w-0 items-center gap-2 rounded-md">
            <GarmentImage garment={garment} category={categories.get(garment.category_id)} variant="compact" className="size-10 shrink-0 rounded-md border border-line" />
            <span className="line-clamp-2 min-w-0 text-sm/5 font-semibold wrap-anywhere group-hover:text-accent">{garment.name}</span>
          </Link>
        </div>
        <QuickWear garment={garment} pending={pending.has(garment.id)} wear={wear} disabled={wearDisabled} size="compact" className="size-11" />
      </div>
      <dl className="mt-2 grid grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,1fr)] gap-2 px-0.5 tabular-nums">
        {[
          ['购入金额', money(garment.purchase_price_unknown ? null : garment.purchase_price, currency)],
          ['穿着次数', number(garment.wear_count) + ' 次'],
          ['单次成本', money(garment.cpw, currency)],
        ].map(([label, value]) => <div key={label} className="min-w-0">
          <dt className="text-xs text-dim">{label}</dt>
          <dd className="mt-0.5 text-sm font-semibold wrap-anywhere">{value}</dd>
        </div>)}
      </dl>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line px-0.5 pt-2 text-xs text-dim">
        <StatusBadge status={garment.status} />
        <span>{seasonText(garment)}</span>
        <time dateTime={garment.purchase_date} className="ml-auto">{date(garment.purchase_date)}</time>
      </div>
    </li>
    })}
  </ul>
}

function GarmentTable(props: ViewProps) {
  const { entries, categories, currency, detailHref, preloadDetail, wear, wearDisabled, pending, selection, retryingJobs, onRetryJob, onRemoveJob } = props
  return <>
    <MobileLedger {...props} />
    <div className="hidden overflow-x-auto rounded-xl border border-line bg-panel shadow-panel md:block" tabIndex={0} role="region" aria-label="衣物表格">
      <table className="w-full min-w-[41rem] border-collapse text-left text-sm tabular-nums">
        <caption className="sr-only">衣物清单</caption>
        <thead className="border-b border-line bg-rail text-xs text-dim">
          <tr>
            {selection && <th scope="col" className="w-11"><span className="sr-only">选择衣物</span></th>}
            <th scope="col" className="px-3 py-3">衣物</th>
            <th scope="col" className="px-2 py-3">季节</th>
            <th scope="col" className="px-2 py-3">状态</th>
            <th scope="col" className="px-2 py-3">购入日期</th>
            <th scope="col" className="px-2 py-3 text-right">购入金额</th>
            <th scope="col" className="px-2 py-3 text-right">穿着次数</th>
            <th scope="col" className="px-2 py-3 text-right">单次成本</th>
            <th scope="col" className="px-3 py-3 text-right">记录穿着</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            if ('job' in entry) return <tr key={entry.key} className="data-row">
              {selection && <td />}
              <td className="px-3 py-2.5" colSpan={7}>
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
            return <tr key={entry.key} className="data-row hover:bg-canvas has-checked:bg-mark">
              {selection && <td className="pl-2"><Selection garment={garment} selection={selection} /></td>}
              <th scope="row" className="max-w-64 px-3 py-2.5 text-left font-normal">
                <Link to={detailHref(garment.id)} onFocus={preloadDetail} onPointerEnter={preloadDetail}
                  className="group flex items-center gap-2.5 rounded-md">
                  <GarmentImage garment={garment} category={category} variant="compact" className="size-10 shrink-0 rounded-md border border-line" />
                  <div className="min-w-0">
                    <p className="line-clamp-2 font-semibold wrap-anywhere group-hover:text-accent">{garment.name}</p>
                    {category && <p className="mt-0.5 text-xs text-dim wrap-anywhere">{category.name}</p>}
                  </div>
                </Link>
              </th>
              <td className="px-2 py-2.5 text-xs whitespace-nowrap text-dim">{seasonText(garment)}</td>
              <td className="px-2 py-2.5 whitespace-nowrap"><StatusBadge status={garment.status} /></td>
              <td className="px-2 py-2.5 whitespace-nowrap text-dim"><time dateTime={garment.purchase_date}>{date(garment.purchase_date)}</time></td>
              <td className="max-w-40 px-2 py-2.5 text-right font-semibold wrap-anywhere">{money(garment.purchase_price_unknown ? null : garment.purchase_price, currency)}</td>
              <td className="px-2 py-2.5 text-right whitespace-nowrap">{number(garment.wear_count)} 次</td>
              <td className="max-w-40 px-2 py-2.5 text-right wrap-anywhere">{money(garment.cpw, currency)}</td>
              <td className="px-3 py-2.5 text-right whitespace-nowrap"><QuickWear garment={garment} pending={pending.has(garment.id)} wear={wear} disabled={wearDisabled} /></td>
            </tr>
          })}
        </tbody>
      </table>
    </div>
  </>
}

function GarmentGallery({ entries, categories, currency, detailHref, preloadDetail, wear, wearDisabled, pending, selection, retryingJobs, onRetryJob, onRemoveJob }: ViewProps) {
  return <div className="grid grid-cols-2 gap-2.5 min-[470px]:grid-cols-3 sm:gap-4 xl:grid-cols-4 2xl:grid-cols-5">
    {entries.map((entry, index) => {
      if ('job' in entry) return <AIIntakeCard key={entry.key} job={entry.job}
        retrying={retryingJobs?.has(entry.job.id)} onRetry={onRetryJob} onRemove={onRemoveJob} />
      const { garment } = entry
      const category = categories.get(garment.category_id)
      return <article key={entry.key} className="relative flex min-w-0 flex-col rounded-xl border border-line bg-panel shadow-panel has-checked:border-accent">
        <Link to={detailHref(garment.id)} onFocus={preloadDetail} onPointerEnter={preloadDetail} className="group block min-w-0 rounded-t-[inherit]">
          <div className="relative">
            <GarmentImage garment={garment} category={category} decorative priority={index === 0 ? 'high' : 'auto'} className="rounded-t-xl border-b border-line" />
            {garment.status !== 'active' && <span className="absolute right-1.5 bottom-1.5 rounded-md border border-line/80 bg-panel/90 shadow-panel backdrop-blur-xs sm:right-2 sm:bottom-2"><StatusBadge status={garment.status} /></span>}
          </div>
          <div className="min-w-0 px-2.5 pt-2 pb-1.5 sm:p-3">
            <h2 className="line-clamp-2 text-sm/5 font-semibold wrap-anywhere group-hover:text-accent sm:min-h-10 sm:text-[0.95rem]">{garment.name}</h2>
            <div className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-dim">
              {category && <><span className="truncate" title={category.name}>{category.name}</span><span aria-hidden="true">／</span></>}
              <span className="shrink-0">{seasonText(garment)}</span>
            </div>
          </div>
        </Link>
        {selection && <Selection garment={garment} selection={selection} className="absolute top-2 left-2 size-10 border border-line bg-panel shadow-panel has-checked:border-accent" />}
        <div className="mt-auto px-2.5 pb-2.5 sm:px-3 sm:pb-3">
          {/* Price is the primary figure; the date sits beside it and yields first. */}
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2">
            <span className="font-semibold wrap-anywhere">{money(garment.purchase_price_unknown ? null : garment.purchase_price, currency)}</span>
            <time dateTime={garment.purchase_date} className="text-xs text-dim">{date(garment.purchase_date)}</time>
          </div>
          {/* Cost per wear gets its own row so a wide figure (¥12,500.00) is never truncated. */}
          <p className="mt-0.5 text-xs text-dim">
            单次成本 <strong className="font-semibold text-ink">{money(garment.cpw, currency)}</strong>
          </p>
          {/* Wear count and the quick "+1" share one row; the button never shares a row with money. */}
          <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-line pt-1.5 text-xs text-dim">
            <span className="min-w-0">{number(garment.wear_count)} 次穿着</span>
            <QuickWear garment={garment} pending={pending.has(garment.id)} wear={wear} disabled={wearDisabled} size="compact"
              className="max-sm:-mr-1 max-sm:size-11 max-sm:shrink-0 max-sm:border max-sm:border-line max-sm:bg-panel max-sm:shadow-panel sm:hidden" />
            <QuickWear garment={garment} pending={pending.has(garment.id)} wear={wear} disabled={wearDisabled} className="hidden sm:inline-flex" />
          </div>
        </div>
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
