import { Link } from 'react-router-dom'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { seasonInfo } from '@/lib/catalog'
import { money, number } from '@/lib/format'
import type { CategoryStats, SeasonStats } from '@/types/api'

const grid = 'var(--line)'
const axis = { fill: 'var(--dim)', fontSize: 11 }
const palette = ['#7771b9', '#557f79', '#a96f68', '#898154', '#6d87af', '#9d779e', '#748063', '#a87750', '#7f78a0', '#578394', '#ac7878', '#8a7c72', '#646b9d', '#7b8d5d', '#946b86']
const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 })

interface ChartTooltipProps {
  active?: boolean
  payload?: readonly { payload?: unknown }[]
  currency: string
}

function ChartTooltip({ active, payload, currency }: ChartTooltipProps) {
  const datum = payload?.[0]?.payload as { label?: string; count?: number; total_price?: number; payload?: { label?: string; count?: number; total_price?: number } } | undefined
  const data = datum?.label ? datum : datum?.payload
  if (!active || !data?.label) return null
  return (
    <div className="rounded-lg border border-line bg-panel px-3 py-2 text-xs leading-5 text-dim shadow-panel">
      <p className="font-semibold text-ink">{data.label}</p>
      <p>衣物 {number(data.count ?? 0)} 件</p>
      <p>购入金额 {money(data.total_price ?? 0, currency)}</p>
    </div>
  )
}

export function SeasonChart({ seasons, currency }: { seasons: SeasonStats[]; currency: string }) {
  const data = seasons.map((item) => ({ ...item, label: seasonInfo[item.season].name }))
  return (
    <div className="h-48 min-w-0" role="group" aria-label="四季衣物件数分布">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={grid} strokeDasharray="3 4" />
          <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={axis} width={35} axisLine={false} tickLine={false} domain={[0, (max: number) => Math.max(1, max)]} />
          <Tooltip content={<ChartTooltip currency={currency} />} cursor={{ fill: 'var(--subtle)' }} />
          <Bar name="衣物件数" dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={54} isAnimationActive={false}>
            {data.map(({ season }) => <Cell key={season} fill={seasonInfo[season].color} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function CategoryChart({ categories, currency }: { categories: CategoryStats[]; currency: string }) {
  const data = categories.filter((item) => item.count > 0).sort((a, b) => b.count - a.count || a.category_id - b.category_id)
    .map((item, index) => ({ ...item, label: item.name, color: palette[index % palette.length] }))
  const total = data.reduce((count, item) => count + item.count, 0)
  return (
    <div className="grid min-w-0 items-center gap-4 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
      <div className="relative h-48 min-w-0" role="group" aria-label="按品类划分的衣物件数">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <PieChart>
            <Pie data={data} dataKey="count" nameKey="label" outerRadius="84%" innerRadius="63%" paddingAngle={data.length > 1 ? 2 : 0}
              stroke="var(--panel)" isAnimationActive={false}>
              {data.map(({ category_id, color }) => <Cell key={category_id} fill={color} />)}
            </Pie>
            <Tooltip content={<ChartTooltip currency={currency} />} />
          </PieChart>
        </ResponsiveContainer>
        <p className="pointer-events-none absolute inset-0 grid place-content-center text-center text-2xl leading-tight font-semibold">
          <span>{number(total)}</span><span className="text-xs font-normal text-dim">件衣物</span>
        </p>
      </div>
      <ul className="max-h-60 min-w-0 overflow-y-auto overscroll-contain pr-1 sm:max-h-68" aria-label="品类件数及金额">
        {data.map((item) => <li key={item.category_id} className="data-row">
          <Link to={`/wardrobe?category_id=${item.category_id}`} className="flex items-start gap-2 rounded-md px-1 py-2 text-xs hover:bg-canvas hover:text-accent">
            <span className="mt-1 size-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
            <span className="min-w-0 flex-1 leading-4 font-medium wrap-anywhere">{item.name}</span>
            <span className="shrink-0 whitespace-nowrap text-dim">{number(item.count)} 件</span>
            <span className="max-w-[45%] text-right text-dim wrap-anywhere">{money(item.total_price, currency)}</span>
          </Link>
        </li>)}
      </ul>
    </div>
  )
}

interface SpendDatum {
  label: string
  count: number
  total_price: number
}

export function SpendChart({ data, yearly, currency }: { data: SpendDatum[]; yearly: boolean; currency: string }) {
  const tickFormat = (value: number) => compact.format(value)
  const axes = <>
    <CartesianGrid vertical={false} stroke={grid} strokeDasharray="3 4" />
    <XAxis dataKey="label" minTickGap={20} tick={axis} axisLine={false} tickLine={false} />
    <YAxis tickFormatter={tickFormat} tick={axis} width={50} axisLine={false} tickLine={false} domain={[0, (max: number) => Math.max(1, max)]} />
    <Tooltip content={<ChartTooltip currency={currency} />} cursor={{ stroke: 'var(--control)', fill: 'var(--subtle)' }} />
  </>
  const margin = { top: 10, right: 15, bottom: 0, left: 0 }
  return (
    <>
      <div className="h-56 min-w-0 sm:h-64" role="group" aria-label={yearly ? '年度购衣支出图' : '近 12 个月购衣支出图'}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          {yearly
            ? <BarChart data={data} margin={margin}>{axes}<Bar name="购衣支出" dataKey="total_price" fill="var(--series-alt)" radius={[4, 4, 0, 0]} maxBarSize={52} isAnimationActive={false} /></BarChart>
            : <AreaChart data={data} margin={margin}>{axes}<Area name="购衣支出" type="linear" dataKey="total_price" stroke="var(--series)" strokeWidth={2} fill="var(--series)" fillOpacity={0.12} isAnimationActive={false} /></AreaChart>}
        </ResponsiveContainer>
      </div>
      <details className="mt-2 border-t border-line pt-2">
        <summary className="w-fit cursor-pointer rounded px-1.5 py-1 text-sm font-medium text-accent hover:bg-mark">查看明细</summary>
        <div className="mt-2 max-h-64 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-dim"><tr>
              <th className="px-2 py-2" scope="col">期间</th><th className="px-2 py-2 text-right" scope="col">件数</th><th className="px-2 py-2 text-right" scope="col">购入金额</th>
            </tr></thead>
            <tbody>{data.map((item) => <tr key={item.label} className="data-row">
              <th className="px-2 py-2 font-medium" scope="row">{item.label}</th><td className="px-2 py-2 text-right">{number(item.count)}</td>
              <td className="px-2 py-2 text-right wrap-anywhere">{money(item.total_price, currency)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </details>
    </>
  )
}
