import { CalendarClock, ChevronDown, Plus, Shirt } from 'lucide-react'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { PageHeading } from '@/components/layout/PageHeading'
import { Badge } from '@/components/ui/Badge'
import { Button, buttonClass } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/EmptyState'
import { Tab, TabList, TabPanel, Tabs } from '@/components/ui/Tabs'
import { seasonInfo } from '@/lib/catalog'
import { money, number } from '@/lib/format'
import { useApiData } from '@/lib/useApiData'
import { usePrefsStore } from '@/stores/usePrefsStore'
import type { Breakdown, CategoryStats, Garment, OverviewStats } from '@/types/api'

const loadCharts = () => import('@/components/charts/OverviewCharts')
const SeasonChart = lazy(() => loadCharts().then(({ SeasonChart }) => ({ default: SeasonChart })))
const CategoryChart = lazy(() => loadCharts().then(({ CategoryChart }) => ({ default: CategoryChart })))
const SpendChart = lazy(() => loadCharts().then(({ SpendChart }) => ({ default: SpendChart })))

// DESIGN.md v2: section titles live outside the card as typographic hierarchy (Apple:
// group by whitespace + hairline), not as a header strip inside the box.
function StatsSection({ title, id, children }: { title: string; id: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="min-w-0">
      <h2 id={id} className="mb-2 px-1 text-base/6 font-semibold tracking-[0.01em]">{title}</h2>
      <Card className="h-full rounded-2xl">{children}</Card>
    </section>
  )
}

function GarmentRow({ garment, children, className = '' }: { garment: Garment; children: ReactNode; className?: string }) {
  return <li className={'data-row ' + className}>
    <Link to={`/wardrobe?garment=${garment.id}`} className="flex min-h-11 items-center gap-3 rounded-md px-1 py-2 text-sm hover:bg-canvas hover:text-accent focus-visible:outline-offset-[-2px]">
      <span className="min-w-0 flex-1 leading-5 font-medium wrap-anywhere line-clamp-2">{garment.name}</span>
      {children}
    </Link>
  </li>
}

function Ranking({ garments, value, empty }: { garments: Garment[]; empty: string; value: (garment: Garment) => string }) {
  if (!garments.length) return <p className="px-4 py-6 text-sm text-dim sm:px-5">{empty}</p>
  return <ol className="list-decimal px-4 pl-9 marker:text-xs marker:text-dim sm:px-5 sm:pl-10">
    {garments.map((garment) => <GarmentRow key={garment.id} garment={garment}>
      <span className="max-w-[50%] text-right text-dim wrap-anywhere">{value(garment)}</span>
    </GarmentRow>)}
  </ol>
}

function IdleList({ garments, empty }: { garments: Garment[]; empty: string }) {
  const [expanded, setExpanded] = useState(false)
  if (!garments.length) return <p className="px-4 py-6 text-sm text-dim sm:px-5">{empty}</p>
  const items = expanded ? garments : garments.slice(0, 8)
  return <div className="px-4 sm:px-5">
    <ul>{items.map((garment) => <GarmentRow key={garment.id} garment={garment}
      className={items.length > 50 ? '[content-visibility:auto] [contain-intrinsic-size:auto_44px]' : undefined}>
      <Badge tone="caution" className="max-w-[50%] shrink-0">{number(garment.days_since_last_worn)} 天未穿</Badge>
    </GarmentRow>)}</ul>
    {garments.length > 8 && <Button size="small" variant="ghost" className="my-2" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
      {expanded ? '收起提醒' : `查看全部 ${number(garments.length)} 项提醒`}
    </Button>}
  </div>
}

function CategoryBreakdown({ categories, currency }: { categories: CategoryStats[]; currency: string }) {
  const [expanded, setExpanded] = useState(false)
  const ranked = categories.filter((item) => item.count > 0).sort((a, b) => b.count - a.count || a.category_id - b.category_id)
  const primary = ranked.slice(0, 7)
  const remaining = ranked.slice(7)
  const colors = new Map<number, string>()
  const used = new Set<number>()
  for (const { category_id } of [...primary].sort((a, b) => a.category_id - b.category_id)) {
    let slot = category_id % 15
    while (used.has(slot)) slot = (slot + 1) % 15
    used.add(slot)
    colors.set(category_id, `var(--category-${slot})`)
  }
  const chartData = primary.map((item) => ({
    ...item, label: item.name, color: colors.get(item.category_id) ?? 'var(--series)',
  }))
  const other = remaining.reduce((sum, item) => ({ count: sum.count + item.count, total_price: sum.total_price + item.total_price }), { count: 0, total_price: 0 })
  const total = primary.reduce((sum, item) => sum + item.count, other.count)
  const otherColor = 'var(--category-other)'
  return <figure aria-label="按品类划分的衣物件数与购入金额"
    className="grid min-w-0 items-start gap-x-5 gap-y-2 p-4 sm:grid-cols-[minmax(0,0.7fr)_minmax(0,1fr)] sm:p-5">
    <Suspense fallback={<div className="hidden h-44 sm:block sm:h-48" aria-hidden="true" />}>
      <CategoryChart data={remaining.length ? [...chartData, { ...other, label: '其他', color: otherColor }] : chartData} total={total} currency={currency} />
    </Suspense>
    <div className="min-w-0">
      <ul aria-label="品类件数及购入金额">
        {[...chartData, ...(expanded ? remaining.map((item) => ({ ...item, color: otherColor })) : [])].map((item) => <li key={item.category_id} className="data-row">
          <Link to={`/wardrobe?category_id=${item.category_id}`}
            className="touch-target flex min-h-8 items-center gap-2 rounded-md px-1 py-1 text-xs hover:bg-canvas hover:text-accent">
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
            <span className="min-w-0 flex-1 leading-4 font-semibold wrap-anywhere">{item.name}</span>
            <span className="shrink-0 whitespace-nowrap text-dim">{number(item.count)} 件</span>
            <span className="max-w-[45%] text-right text-dim wrap-anywhere">{money(item.total_price, currency)}</span>
          </Link>
        </li>)}
      </ul>
      {remaining.length > 0 && <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 border-t border-line px-1 text-xs text-dim">
        <span className="wrap-anywhere">其他 {number(other.count)} 件　{money(other.total_price, currency)}</span>
        <Button variant="ghost" size="small" className="px-1 text-accent-ink" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? '收起其他品类' : `查看全部 ${number(ranked.length)} 个品类`}
        </Button>
      </div>}
    </div>
  </figure>
}

function SpendBreakdown({ data, interval, currency }: { data: (Breakdown & { label: string })[]; interval: 'month' | 'year'; currency: string }) {
  const empty = data.every((item) => item.count === 0)
  return <figure aria-label={interval === 'year' ? '年度购衣支出' : '近 12 个月购衣支出'}>
    {currency.length > 3 && <p className="mb-2 text-xs text-dim wrap-anywhere">金额单位 {currency}</p>}
    {empty
      ? <p className="flex h-28 items-center justify-center rounded-lg border border-dashed border-line text-sm text-dim">
        {interval === 'year' ? '还没有按年的购入记录' : '近 12 个月没有购入衣物'}
      </p>
      : <Suspense fallback={<div className="h-52 sm:h-64" aria-hidden="true" />}>
        <SpendChart data={data} interval={interval} currency={currency} />
      </Suspense>}
    {data.length > 0 && <details className="mt-2 border-t border-line pt-2">
      {/* F25: consistent disclosure pattern — chevron rotate, not the native triangle. */}
      <summary className="touch-target flex w-fit cursor-pointer list-none items-center gap-1.5 rounded px-1.5 py-2 text-sm font-medium text-accent-ink hover:bg-mark [&::-webkit-details-marker]:hidden">
        查看支出明细<ChevronDown size={15} aria-hidden="true" className="text-dim motion-safe:transition-transform [details[open]>summary>&]:rotate-180" />
      </summary>
      <table className="mt-2 w-full table-fixed text-left text-sm tabular-nums">
        <thead className="border-b border-line text-dim"><tr>
          <th className="px-2 py-2" scope="col">期间</th><th className="px-2 py-2 text-right" scope="col">件数</th>
          <th className="px-2 py-2 text-right" scope="col">购入金额</th>
        </tr></thead>
        <tbody>{data.map((item) => <tr key={item.label} className="data-row">
          <th className="px-2 py-2 font-medium" scope="row">{item.label}</th>
          <td className="px-2 py-2 text-right">{number(item.count)}</td>
          <td className="px-2 py-2 text-right wrap-anywhere">{money(item.total_price, currency)}</td>
        </tr>)}</tbody>
      </table>
    </details>}
  </figure>
}

export default function OverviewPage() {
  const { data, error, loading, reload } = useApiData<OverviewStats>('/stats/overview')
  const [params, setParams] = useSearchParams()
  const yearly = params.get('spend') === 'year'
  const preferences = usePrefsStore((state) => state.preferences)
  const currency = preferences?.currency_symbol ?? '¥'
  const maxSeasonCount = Math.max(1, ...(data?.seasons.map(({ count }) => count) ?? []))
  const monthlyData = data?.monthly_spend.map((item) => ({ ...item, label: item.month })) ?? []
  const yearlyData = data?.yearly_spend.map((item) => ({ ...item, label: String(item.year) })) ?? []

  return (
    <>
      <PageHeading title="衣橱概览" />
      {error && <Card><ErrorState message={error} retry={reload} /></Card>}
      {!data && loading && <Card><LoadingState /></Card>}
      {data && <div className="space-y-5">
        <Card className="overflow-hidden rounded-2xl">
          <dl aria-label="衣橱关键指标" className="grid grid-cols-[1fr_1fr_1.4fr] md:grid-cols-[1.5fr_1fr_1fr_1.2fr]">
            <div className="col-span-full min-w-0 border-b border-line bg-rail/60 px-4 py-4 sm:px-5 md:col-span-1 md:border-r md:border-b-0">
              <dt className="text-sm leading-5 font-medium text-dim">累计净投入</dt>
              {/* display-small 36/44 (30/38 compact) — the ledger's hero figure, tabular. */}
              <dd className="mt-1 text-[1.875rem]/[2.375rem] font-semibold tracking-[-0.02em] wrap-anywhere sm:text-4xl/11">{money(data.summary.total_net_cost, currency)}</dd>
            </div>
            {(() => {
              // F24: when every garment is active the two KPIs duplicate — merge into one fact.
              const allActive = data.summary.total_count === data.summary.active_count
              const secondaries = [
                { key: 'total', label: allActive ? '衣物总数（全部在穿）' : '衣物总数', value: number(data.summary.total_count), unit: '件', href: '/wardrobe' },
                ...(allActive ? [] : [{ key: 'active', label: '在穿衣物', value: number(data.summary.active_count), unit: '件', href: '/wardrobe?status=active' }]),
                { key: 'cpw', label: <span title="综合单次成本 = 累计净投入 ÷ 累计穿着次数">综合单次成本<span className="sr-only">（净投入 ÷ 累计穿着次数）</span></span>, value: money(data.summary.average_cpw, currency) },
              ]
              return secondaries.map(({ key, label, value, unit, href }) => <div key={key}
                className="relative min-w-0 border-r border-line px-3 py-3 last:border-r-0 sm:px-5 md:py-4">
                <dt className="text-xs leading-5 font-medium text-dim sm:text-sm">
                  {href ? <Link className="rounded-sm after:absolute after:inset-0 hover:text-accent hover:underline" to={href}>{label}</Link> : label}
                </dt>
                <dd className="mt-1 text-lg leading-tight font-semibold tracking-[-0.015em] wrap-anywhere sm:text-2xl">
                  {value}{unit && <span className="ml-1 text-xs font-normal tracking-normal text-dim">{unit}</span>}
                </dd>
              </div>)
            })()}
          </dl>
        </Card>

        {data.summary.total_count === 0 ? <Card>
          <EmptyState title="衣橱还是空的" description="添加第一件衣物后，这里会显示支出趋势、四季与品类分布，以及穿着排行。" icon={Shirt}>
            <Link to="/wardrobe" className={buttonClass('primary')}><Plus size={16} aria-hidden="true" />去衣橱添加衣物</Link>
          </EmptyState>
        </Card> : <>
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <StatsSection title="购衣支出" id="spend-stats">
              <Tabs value={yearly ? 'year' : 'month'} onValueChange={(value) => {
                const next = new URLSearchParams(params)
                if (value === 'year') next.set('spend', 'year')
                else next.delete('spend')
                setParams(next, { preventScrollReset: true })
              }} className="p-4 sm:p-5">
                <TabList aria-label="购衣支出统计区间" className="mb-4 inline-flex flex-wrap gap-1 rounded-lg border border-line bg-canvas p-0.5">
                  <Tab className="choice" value="month">近 12 个月</Tab>
                  <Tab className="choice" value="year">按年</Tab>
                </TabList>
                <TabPanel value="month"><SpendBreakdown data={monthlyData} interval="month" currency={currency} /></TabPanel>
                <TabPanel value="year">
                  {yearlyData.length > 0 ? <SpendBreakdown data={yearlyData} interval="year" currency={currency} />
                    : <EmptyState title="还没有年度购入记录" icon={CalendarClock} />}
                </TabPanel>
              </Tabs>
            </StatsSection>
            <div className="min-w-0 space-y-5">
              <StatsSection title="品类分布" id="category-stats">
                <CategoryBreakdown categories={data.categories} currency={currency} />
              </StatsSection>
              <StatsSection title="闲置提醒" id="idle-alerts">
                <IdleList garments={data.idle_alerts} empty={preferences ?
                  `目前没有达到 ${number(preferences.idle_warn_days)} 天提醒阈值的衣物。` : '目前没有闲置提醒。'} />
              </StatsSection>
            </div>
          </div>
          <StatsSection title="四季分布" id="season-stats">
            <figure aria-label="各季节的衣物件数与购入金额" aria-describedby="season-note" className="p-4 sm:p-5">
              <ul className="mb-3 sm:grid sm:grid-cols-4 sm:gap-2">
                {data.seasons.map((item) => {
                  const { icon: Icon, name, color } = seasonInfo[item.season]
                  return <li key={item.season} className="data-row min-w-0 sm:border-0">
                    <Link to={`/wardrobe?season=${item.season}`}
                      className="grid min-h-11 min-w-0 grid-cols-[4rem_minmax(0,1fr)_3rem_minmax(0,1.1fr)] items-center gap-2 rounded-lg px-1 py-1.5 hover:bg-subtle sm:block sm:bg-canvas sm:p-2.5">
                      <span className="flex items-center gap-1 text-xs font-semibold" style={{ color }}><Icon size={15} aria-hidden="true" />{name}</span>
                      <span aria-hidden="true" className="h-1.5 rounded-full bg-subtle sm:hidden">
                        <span className="block h-full rounded-full" style={{ width: `${item.count / maxSeasonCount * 100}%`, background: color }} />
                      </span>
                      <span className="text-right text-sm font-semibold sm:mt-1 sm:block sm:text-left sm:text-lg">{number(item.count)} <span className="text-xs font-normal text-dim">件</span></span>
                      <span className="text-right text-xs text-dim wrap-anywhere sm:block sm:text-left">{money(item.total_price, currency)}</span>
                    </Link>
                  </li>
                })}
              </ul>
              <div className="hidden sm:block"><Suspense fallback={<div className="h-36" aria-hidden="true" />}>
                <SeasonChart seasons={data.seasons} currency={currency} />
              </Suspense></div>
              <figcaption id="season-note" className="mt-2 text-xs leading-5 text-dim">跨季衣物计入每个适穿季节。</figcaption>
            </figure>
          </StatsSection>

          <div className="grid gap-5 xl:grid-cols-2">
            <StatsSection title="单次穿着成本最低" id="best-cpw">
              <Ranking garments={data.best_cpw_garments} empty="记录穿着后即可查看排行。" value={(item) => money(item.cpw, currency)} />
            </StatsSection>
            <StatsSection title="穿着次数最多" id="most-worn">
              <Ranking garments={data.most_worn_garments} empty="还没有穿着排行。" value={(item) => `${number(item.wear_count)} 次`} />
            </StatsSection>
          </div>
        </>}
      </div>}
    </>
  )
}
