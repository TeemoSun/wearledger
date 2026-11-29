import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { date, money, number } from '@/lib/format'
import type { Category, Garment, ViewMode } from '@/types/api'
import { GarmentImage } from './GarmentImage'
import { SeasonBadges, StatusBadge } from './GarmentBadges'

interface CollectionProps {
  items: Garment[]
  categories: Map<number, Category>
  view: ViewMode
  currency: string
  detailHref: (id: number) => string
  wear: (garment: Garment) => void
  pending: ReadonlySet<number>
  selected?: ReadonlySet<number>
  toggle?: (id: number) => void
}

function Selection({ garment, selected, toggle, floating = false }: {
  garment: Garment; selected: boolean; toggle: (id: number) => void; floating?: boolean
}) {
  return <label className={floating
    ? 'absolute top-2 left-2 grid size-10 cursor-pointer place-items-center rounded-lg border border-line bg-panel shadow-panel has-checked:border-accent'
    : 'grid size-9 cursor-pointer place-items-center rounded-lg hover:bg-subtle'}>
    <input type="checkbox" aria-label={`选择 ${garment.name}`} className="size-4 accent-accent"
      checked={selected} onChange={() => toggle(garment.id)} />
  </label>
}

function QuickWear({ garment, pending, wear }: { garment: Garment; pending: boolean; wear: CollectionProps['wear'] }) {
  return <Button size="small" onClick={() => wear(garment)} busy={pending}
    aria-label={pending ? `记录中…（${garment.name}）` : `+1 穿一次（${garment.name}）`} className="shrink-0 px-2 text-accent sm:px-2.5">
    {pending ? '记录中…' : '+1 穿一次'}
  </Button>
}

export function GarmentCollection({ items, categories, view, currency, detailHref, wear, pending, selected, toggle }: CollectionProps) {
  if (view === 'table') {
    return (
      <div className="overflow-x-auto rounded-xl border border-line bg-panel shadow-panel" tabIndex={0} role="region" aria-label="衣物表格，可横向滚动">
        <table className="w-full min-w-[47rem] border-collapse text-left text-sm">
          <caption className="sr-only">衣物清单</caption>
          <thead className="border-b border-line bg-rail text-xs text-dim">
            <tr>
              {toggle && <th scope="col" className="w-12 px-2"><span className="sr-only">选择衣物</span></th>}
              <th scope="col" className="px-3 py-3">衣物</th>
              <th scope="col" className="px-2 py-3">季节</th>
              <th scope="col" className="px-2 py-3">状态</th>
              <th scope="col" className="px-2 py-3">购入日期</th>
              <th scope="col" className="px-2 py-3 text-right">购入金额</th>
              <th scope="col" className="px-2 py-3 text-right">穿着次数</th>
              <th scope="col" className="px-2 py-3 text-right">单次成本</th>
              <th scope="col" className="px-3 py-3 text-right">打卡</th>
            </tr>
          </thead>
          <tbody>
            {items.map((garment) => {
              const category = categories.get(garment.category_id)
              return <tr key={garment.id} className="data-row hover:bg-canvas has-checked:bg-mark">
                {toggle && <td className="px-2"><Selection garment={garment} selected={selected?.has(garment.id) ?? false} toggle={toggle} /></td>}
                <td className="max-w-64 px-3 py-2.5">
                  <Link to={detailHref(garment.id)} className="group flex items-center gap-2.5 rounded-md">
                    <GarmentImage garment={garment} group={category?.group_name} compact className="size-10 shrink-0 rounded-md border border-line" />
                    <div className="min-w-0">
                      <p className="font-semibold wrap-anywhere group-hover:text-accent">{garment.name}</p>
                      {category && <p className="mt-0.5 text-xs text-dim wrap-anywhere">{category.name}</p>}
                    </div>
                  </Link>
                </td>
                <td className="px-2 py-2.5"><SeasonBadges seasons={garment.seasons} /></td>
                <td className="px-2 py-2.5 whitespace-nowrap"><StatusBadge status={garment.status} /></td>
                <td className="px-2 py-2.5 whitespace-nowrap text-dim"><time dateTime={garment.purchase_date}>{date(garment.purchase_date)}</time></td>
                <td className="px-2 py-2.5 text-right font-semibold wrap-anywhere">{money(garment.purchase_price, currency)}</td>
                <td className="px-2 py-2.5 text-right whitespace-nowrap">{number(garment.wear_count)} 次</td>
                <td className="px-2 py-2.5 text-right wrap-anywhere">{money(garment.cpw, currency)}</td>
                <td className="px-3 py-2.5 text-right whitespace-nowrap"><QuickWear garment={garment} pending={pending.has(garment.id)} wear={wear} /></td>
              </tr>
            })}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-2 gap-3 min-[470px]:grid-cols-3 sm:gap-4 xl:grid-cols-4 2xl:grid-cols-5">
      {items.map((garment, index) => {
        const category = categories.get(garment.category_id)
        return <article key={garment.id} className="relative flex min-w-0 flex-col rounded-xl border border-line bg-panel shadow-panel has-checked:border-accent">
          <Link to={detailHref(garment.id)} className="group block min-w-0 rounded-t-[inherit]">
            <GarmentImage garment={garment} group={category?.group_name} eager={index === 0} className="rounded-t-[inherit] border-b border-line" />
            <div className="min-w-0 space-y-2 p-2.5 pb-2 sm:p-3">
              <h2 className="text-sm leading-5 font-semibold wrap-anywhere group-hover:text-accent sm:text-[0.95rem]">{garment.name}</h2>
              <div className="flex flex-wrap items-center gap-1">
                {category && <Badge className="max-w-full wrap-anywhere">{category.name}</Badge>}<StatusBadge status={garment.status} />
              </div>
              <SeasonBadges seasons={garment.seasons} />
            </div>
          </Link>
          {toggle && <Selection garment={garment} selected={selected?.has(garment.id) ?? false} toggle={toggle} floating />}
          <div className="mt-auto space-y-2 px-2.5 pb-2.5 sm:px-3 sm:pb-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <span className="font-semibold wrap-anywhere">{money(garment.purchase_price, currency)}</span>
              <time dateTime={garment.purchase_date} className="text-xs text-dim">{date(garment.purchase_date)}</time>
            </div>
            <div className="flex flex-wrap items-start justify-between gap-x-1.5 gap-y-1 border-t border-line pt-2">
              <span className="text-xs leading-5 text-dim">{number(garment.wear_count)} 次</span>
              <Badge tone="accent" className="max-w-full px-1.5 wrap-anywhere" title="单次穿着成本">单次 {money(garment.cpw, currency)}</Badge>
              <QuickWear garment={garment} pending={pending.has(garment.id)} wear={wear} />
            </div>
          </div>
        </article>
      })}
    </div>
  )
}
