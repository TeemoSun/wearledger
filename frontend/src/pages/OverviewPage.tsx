import { ArrowUpRight, CalendarClock, ChartNoAxesColumn, CircleDollarSign, Layers, Shirt } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CategoryChart, SeasonChart, SpendChart } from '@/components/charts/OverviewCharts'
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
import type { Garment, OverviewStats } from '@/types/api'

function StatsSection({ title, id, children }: { title: string; id: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="min-w-0">
      <Card className="h-full">
        <div className="border-b border-line px-4 py-3.5 sm:px-5">
          <h2 id={id} className="text-base font-semibold">{title}</h2>
        </div>
        {children}
      </Card>
    </section>
  )
}

function GarmentList({ garments, value, ordered = false, empty, idle = false }: {
  garments: Garment[]; ordered?: boolean; empty: string; idle?: boolean; value: (garment: Garment) => string
}) {
  const [expanded, setExpanded] = useState(false)
  if (!garments.length) return <p className="px-4 py-6 text-sm text-dim sm:px-5">{empty}</p>
  const List = ordered ? 'ol' : 'ul'
  const items = expanded ? garments : garments.slice(0, idle ? 8 : 10)
  return (
    <div className="px-4 sm:px-5">
      <List className={expanded ? 'max-h-96 overflow-y-auto overscroll-contain' : undefined}>
        {items.map((garment, index) => <li key={garment.id} className={items.length > 50 ? 'data-row [content-visibility:auto] [contain-intrinsic-size:auto_44px]' : 'data-row'}>
          <Link to={`/wardrobe?garment=${garment.id}`} className="flex min-h-11 items-center gap-2 rounded-md px-1 py-2 text-sm hover:bg-canvas hover:text-accent focus-visible:outline-offset-[-2px]">
            {ordered && <span aria-hidden="true" className="w-6 shrink-0 text-xs text-dim">{number(index + 1)}</span>}
            <span className="min-w-0 flex-1 font-medium wrap-anywhere">{garment.name}</span>
            {idle ? <Badge tone="caution" className="max-w-[50%] shrink-0">{value(garment)}</Badge>
              : <span className="max-w-[50%] text-right text-dim wrap-anywhere">{value(garment)}</span>}
          </Link>
        </li>)}
      </List>
      {idle && garments.length > 8 && <Button size="small" variant="ghost" className="my-2" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
        {expanded ? '收起提醒' : `查看全部 ${number(garments.length)} 项提醒`}
      </Button>}
    </div>
  )
}

export default function OverviewPage() {
  const { data, error, loading, reload } = useApiData<OverviewStats>('/stats/overview')
  const [params, setParams] = useSearchParams()
  const yearly = params.get('spend') === 'year'
  const preferences = usePrefsStore((state) => state.preferences)
  const currency = preferences?.currency_symbol ?? '¥'
  const monthlyData = data?.monthly_spend.map((item) => ({ ...item, label: item.month })) ?? []
  const yearlyData = data?.yearly_spend.map((item) => ({ ...item, label: String(item.year) })) ?? []

  return (
    <>
      <PageHeading title="衣橱概览" description="看看衣橱里有什么、花了多少、哪些衣物最常穿。">
        <Link to="/wardrobe" className={buttonClass('secondary')}>查看衣橱<ArrowUpRight size={16} aria-hidden="true" /></Link>
      </PageHeading>
      {error && <Card><ErrorState message={error} retry={reload} /></Card>}
      {!data && loading && <Card><LoadingState /></Card>}
      {data && <div className="space-y-5">
        <Card>
          <dl aria-label="衣橱关键指标" className="grid grid-cols-2 lg:grid-cols-4">
            {[
              { label: '衣物总数', value: number(data.summary.total_count), unit: '件', href: '/wardrobe', icon: Layers },
              { label: '在穿衣物', value: number(data.summary.active_count), unit: '件', href: '/wardrobe?status=active', icon: Shirt },
              { label: '累计净投入', value: money(data.summary.total_net_cost, currency), icon: CircleDollarSign },
              { label: '综合单次穿着成本', value: money(data.summary.average_cpw, currency), icon: ChartNoAxesColumn },
            ].map(({ label, value, unit, href, icon: Icon }) => <div key={label}
              className="min-w-0 border-line p-3.5 odd:border-r nth-[-n+2]:border-b sm:p-5 lg:border-r lg:nth-[-n+2]:border-b-0 lg:last:border-r-0">
              <dt className="text-xs leading-5 font-medium text-dim sm:text-sm">
                {href ? <Link className="inline-flex items-center gap-2 rounded-sm hover:text-accent hover:underline" to={href}><Icon size={16} aria-hidden="true" />{label}</Link>
                  : <span className="inline-flex items-center gap-2"><Icon size={16} aria-hidden="true" className="shrink-0" />{label}</span>}
              </dt>
              <dd className="mt-2 text-xl leading-tight font-semibold tracking-[-0.025em] wrap-anywhere sm:text-[1.65rem]">
                {value}{unit && <span className="ml-1 text-xs font-normal tracking-normal text-dim">{unit}</span>}
              </dd>
            </div>)}
          </dl>
        </Card>

        <div className="grid gap-5 xl:grid-cols-2">
          <StatsSection title="四季分布" id="season-stats">
            <div className="p-4 sm:p-5">
              <div className="mb-4 grid grid-cols-2 gap-2 min-[430px]:grid-cols-4">
                {data.seasons.map((item) => {
                  const { icon: Icon, name, color } = seasonInfo[item.season]
                  return <Link key={item.season} to={`/wardrobe?season=${item.season}`}
                    className="min-w-0 rounded-lg border border-line bg-canvas p-2.5 hover:border-control hover:bg-subtle sm:p-3">
                    <span className="flex items-center gap-1.5 text-xs font-semibold" style={{ color }}><Icon size={15} aria-hidden="true" />{name}</span>
                    <span className="mt-2 block text-lg leading-tight font-semibold">{number(item.count)} <span className="text-xs font-normal text-dim">件</span></span>
                    <span className="mt-0.5 block text-xs text-dim wrap-anywhere">{money(item.total_price, currency)}</span>
                  </Link>
                })}
              </div>
              <SeasonChart seasons={data.seasons} currency={currency} />
              <p className="mt-2 text-xs leading-5 text-dim">跨季衣物计入每个适穿季节。</p>
            </div>
          </StatsSection>
          <StatsSection title="品类分布" id="category-stats">
            {data.summary.total_count
              ? <div className="p-4 sm:p-5"><CategoryChart categories={data.categories} currency={currency} /></div>
              : <EmptyState title="还没有衣物分布" description="衣物入库后，这里会显示各品类的件数和购入金额。" icon={Layers} />}
          </StatsSection>
        </div>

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
            <TabPanel value="month"><SpendChart data={monthlyData} yearly={false} currency={currency} /></TabPanel>
            <TabPanel value="year">
              {yearlyData.length > 0 ? <SpendChart data={yearlyData} yearly currency={currency} />
                : <EmptyState title="还没有年度购入记录" icon={CalendarClock} />}
            </TabPanel>
          </Tabs>
        </StatsSection>

        <div className="grid gap-5 xl:grid-cols-3">
          <StatsSection title="单次穿着成本最低" id="best-cpw">
            <GarmentList garments={data.best_cpw_garments} ordered empty="记录穿着后即可查看排行。" value={(item) => money(item.cpw, currency)} />
          </StatsSection>
          <StatsSection title="穿着次数最多" id="most-worn">
            <GarmentList garments={data.most_worn_garments} ordered empty="还没有穿着排行。" value={(item) => `${number(item.wear_count)} 次`} />
          </StatsSection>
          <StatsSection title="闲置提醒" id="idle-alerts">
            <GarmentList garments={data.idle_alerts} idle empty={preferences ?
              `目前没有达到 ${number(preferences.idle_warn_days)} 天提醒阈值的衣物。` : '目前没有闲置提醒。'}
              value={(item) => `${number(item.days_since_last_worn)} 天未穿`} />
          </StatsSection>
        </div>
      </div>}
    </>
  )
}
