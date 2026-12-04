import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { seasonInfo } from '@/lib/catalog'
import { money, number } from '@/lib/format'
import type { Breakdown, SeasonStats } from '@/types/api'

const grid = 'var(--line)'
const axis = { fill: 'var(--dim)', fontSize: 11 }

interface ChartDatum extends Breakdown {
  label: string
}

interface ChartTooltipProps {
  active?: boolean
  payload?: readonly { payload?: unknown }[]
  currency: string
}

function ChartTooltip({ active, payload, currency }: ChartTooltipProps) {
  const item = payload?.[0]?.payload as (ChartDatum & { payload?: ChartDatum }) | undefined
  const data = item?.label ? item : item?.payload
  if (!active || !data?.label) return null
  return (
    <div className="rounded-lg border border-line bg-panel px-3 py-2 text-xs leading-5 text-dim shadow-panel">
      <p className="font-semibold text-ink">{data.label}</p>
      <p>衣物 {number(data.count)} 件</p>
      <p>购入金额 {money(data.total_price, currency)}</p>
    </div>
  )
}

function SeasonChart({ seasons, currency }: { seasons: SeasonStats[]; currency: string }) {
  const data = seasons.map((item) => ({ ...item, label: seasonInfo[item.season].name }))
  return (
    <div className="h-36 min-w-0" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={data} accessibilityLayer={false} margin={{ top: 8, right: 6, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={grid} strokeDasharray="3 4" />
          <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={axis} width={35} axisLine={false} tickLine={false} domain={[0, (max: number) => Math.max(1, max)]} />
          <Tooltip content={<ChartTooltip currency={currency} />} cursor={{ fill: 'var(--subtle)' }} />
          <Bar name="衣物件数" dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={44} isAnimationActive={false}>
            {data.map(({ season }) => <Cell key={season} fill={seasonInfo[season].color} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

function CategoryChart({ data, total, currency }: { data: (ChartDatum & { color: string })[]; total: number; currency: string }) {
  return (
    <div className="relative hidden h-48 min-w-0 sm:block" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <PieChart accessibilityLayer={false}>
          <Pie data={data} dataKey="count" nameKey="label" outerRadius="87%" innerRadius="67%" paddingAngle={data.length > 1 ? 2 : 0}
            stroke="var(--panel)" isAnimationActive={false}>
            {data.map(({ label, color }, index) => <Cell key={label + index} fill={color} />)}
          </Pie>
          <Tooltip content={<ChartTooltip currency={currency} />} />
        </PieChart>
      </ResponsiveContainer>
      <p className="pointer-events-none absolute inset-0 grid place-content-center text-center text-2xl leading-tight font-semibold">
        <span>{number(total)}</span><span className="text-xs font-normal text-dim">件衣物</span>
      </p>
    </div>
  )
}

function spendTicks(data: ChartDatum[]) {
  const max = Math.max(1, ...data.map((item) => item.total_price))
  const roughStep = max / 4
  const base = 10 ** Math.max(0, Math.floor(Math.log10(roughStep)))
  const step = ([1, 2, 5, 10].find((value) => value * base >= roughStep) ?? 10) * base
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, index) => index * step)
}

const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 0 })

function SpendChart({ data, interval, currency }: { data: ChartDatum[]; interval: 'month' | 'year'; currency: string }) {
  const ticks = spendTicks(data)
  const symbol = currency.length <= 3 ? currency : ''
  const tickFormat = (value: number) => symbol + (value >= 100_000 ? compact.format(value) : number(value))
  const width = Math.min(112, Math.max(44, tickFormat(ticks[ticks.length - 1]).length * 8 + 8))
  const axes = <>
    <CartesianGrid vertical={false} stroke={grid} strokeDasharray="3 4" />
    <XAxis dataKey="label" minTickGap={20} tick={axis} axisLine={false} tickLine={false} />
    <YAxis ticks={ticks} tickFormatter={tickFormat} allowDecimals={false} tick={axis} width={width} axisLine={false} tickLine={false}
      domain={[0, ticks[ticks.length - 1]]} />
    <Tooltip content={<ChartTooltip currency={currency} />} cursor={{ stroke: 'var(--control)', fill: 'var(--subtle)' }} />
  </>
  const margin = { top: 10, right: 12, bottom: 0, left: 0 }
  return (
    <div className="h-52 min-w-0 sm:h-64" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        {interval === 'year'
          ? <BarChart accessibilityLayer={false} data={data} margin={margin}>{axes}<Bar name="购衣支出" dataKey="total_price" fill="var(--series-alt)" radius={[4, 4, 0, 0]} maxBarSize={52} isAnimationActive={false} /></BarChart>
          : <AreaChart accessibilityLayer={false} data={data} margin={margin}>{axes}<Area name="购衣支出" type="linear" dataKey="total_price" stroke="var(--series)" strokeWidth={2} fill="var(--series)" fillOpacity={0.12} isAnimationActive={false} /></AreaChart>}
      </ResponsiveContainer>
    </div>
  )
}

export { SeasonChart, CategoryChart, SpendChart }
