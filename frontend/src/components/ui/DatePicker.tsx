import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, useState, type KeyboardEvent, type Ref } from 'react'
import { cn } from '@/lib/cn'
import { date, isValidIsoDate } from '@/lib/format'
import { useAppToday } from '@/lib/useAppToday'
import { Button } from './Button'
import { Dialog } from './Dialog'
import { controlClass } from './Input'

interface DatePickerProps {
  id?: string
  ref?: Ref<HTMLButtonElement>
  name?: string
  value: string
  onChange: (value: string) => void
  label?: string
  placeholder?: string
  disabled?: boolean
  invalid?: boolean
  describedBy?: string
  clearable?: boolean
  className?: string
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'] as const
const MONTHS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'] as const

function pad2(n: number) {
  return String(n).padStart(2, '0')
}

function pad4(n: number) {
  return String(n).padStart(4, '0')
}

function toIso(year: number, month: number, day: number) {
  return `${pad4(year)}-${pad2(month)}-${pad2(day)}`
}

function parseParts(iso: string): { year: number; month: number; day: number } | null {
  if (!isValidIsoDate(iso)) return null
  const [year, month, day] = iso.split('-').map(Number)
  return { year, month, day }
}

function daysInMonth(year: number, month: number) {
  const dt = new Date(0)
  dt.setUTCFullYear(year, month, 0)
  return dt.getUTCDate()
}

function mondayIndex(year: number, month: number, day: number) {
  const dt = new Date(0)
  dt.setUTCFullYear(year, month - 1, day)
  // 将 getUTCDay() (0=周日..6=周六) 映射为 0=周一..6=周日
  return (dt.getUTCDay() + 6) % 7
}

function buildMonthCells(year: number, month: number) {
  const leading = mondayIndex(year, month, 1)
  const currentTotal = daysInMonth(year, month)
  const prevYear = month === 1 ? year - 1 : year
  const prevMonth = month === 1 ? 12 : month - 1
  const prevTotal = daysInMonth(prevYear, prevMonth)
  const nextYear = month === 12 ? year + 1 : year
  const nextMonth = month === 12 ? 1 : month + 1

  const cells: { iso: string; day: number; outside: boolean }[] = []
  for (let i = leading - 1; i >= 0; i--) {
    const day = prevTotal - i
    cells.push({ iso: toIso(prevYear, prevMonth, day), day, outside: true })
  }
  for (let day = 1; day <= currentTotal; day++) {
    cells.push({ iso: toIso(year, month, day), day, outside: false })
  }
  const trailing = 42 - cells.length
  for (let day = 1; day <= trailing; day++) {
    cells.push({ iso: toIso(nextYear, nextMonth, day), day, outside: true })
  }
  return cells
}

export function DatePicker({
  id,
  ref,
  name,
  value,
  onChange,
  label = '选择日期',
  placeholder = '选择日期',
  disabled,
  invalid,
  describedBy,
  clearable = false,
  className,
}: DatePickerProps) {
  const todayStr = useAppToday()
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<'day' | 'month' | 'year'>('day')

  const initialParts = parseParts(value) ?? parseParts(todayStr) ?? { year: 2026, month: 1, day: 1 }
  const [viewYear, setViewYear] = useState(initialParts.year)
  const [viewMonth, setViewMonth] = useState(initialParts.month)
  const [focusedDay, setFocusedDay] = useState('')

  const cells = useMemo(() => buildMonthCells(viewYear, viewMonth), [viewYear, viewMonth])
  const canFocus = (iso: string) => cells.some((cell) => !cell.outside && cell.iso === iso)
  const activeDay = cells.some((cell) => cell.iso === focusedDay) ? focusedDay
    : [value, todayStr].find(canFocus) ?? toIso(viewYear, viewMonth, 1)
  const decadeStart = Math.max(1, Math.floor((viewYear - 1) / 12) * 12 + 1)
  const years = useMemo(
    () => Array.from({ length: 12 }, (_, idx) => decadeStart + idx).filter((y) => y <= 9999),
    [decadeStart],
  )

  function openPicker() {
    if (disabled) return
    const anchor = parseParts(value) ?? parseParts(todayStr) ?? { year: 2026, month: 1, day: 1 }
    setViewYear(anchor.year)
    setViewMonth(anchor.month)
    setFocusedDay('')
    setMode('day')
    setOpen(true)
  }

  function shiftMonth(delta: number) {
    const total = viewYear * 12 + (viewMonth - 1) + delta
    const nextYear = Math.min(9999, Math.max(1, Math.floor(total / 12)))
    const nextMonth = ((total % 12) + 12) % 12 + 1
    setViewYear(nextYear)
    setViewMonth(nextMonth)
    setFocusedDay('')
  }

  function selectDate(next: string) {
    onChange(next)
    setOpen(false)
  }

  function navigateDays(event: KeyboardEvent<HTMLDivElement>) {
    const buttons = Array.from(event.currentTarget.querySelectorAll('button'))
    const offset = buttons.indexOf(event.target as HTMLButtonElement)
    if (offset < 0) return
    const positions: Record<string, number> = {
      ArrowLeft: offset - 1,
      ArrowRight: offset + 1,
      ArrowUp: offset - 7,
      ArrowDown: offset + 7,
      Home: offset - offset % 7,
      End: offset + 6 - offset % 7,
    }
    if (!Object.hasOwn(positions, event.key)) return
    event.preventDefault()
    buttons[positions[event.key]]?.focus()
  }

  const displayText = isValidIsoDate(value) ? value.replaceAll('-', '/') : ''

  return (
    <>
      {name && <input type="hidden" name={name} value={value} />}
      <button
        id={id}
        ref={ref}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={displayText ? `${label}，${displayText}` : label}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onClick={openPicker}
        className={cn(
          controlClass,
          'flex items-center justify-between gap-2 text-left tabular-nums',
          !displayText && 'text-dim',
          className,
        )}
      >
        <span className="truncate">{displayText || placeholder}</span>
        <Calendar size={16} aria-hidden="true" className="shrink-0 text-dim" />
      </button>

      {open && (
        <Dialog
          title={label}
          size="small"
          priority
          onClose={() => setOpen(false)}
          className="max-w-sm"
          footer={
            <div className="flex items-center justify-between gap-2">
              <Button variant="ghost" size="small" onClick={() => selectDate(todayStr)}>
                今天
              </Button>
              <div className="flex items-center gap-1.5">
                {clearable && value && (
                  <Button variant="ghost" size="small" onClick={() => selectDate('')}>
                    清空
                  </Button>
                )}
                <Button variant="secondary" size="small" onClick={() => setOpen(false)}>
                  关闭
                </Button>
              </div>
            </div>
          }
        >
          <div className="p-3.5 sm:p-4">
            {mode === 'day' && (
              <div>
                <div className="mb-2.5 flex items-center justify-between gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-9"
                    aria-label="上个月"
                    disabled={viewYear <= 1 && viewMonth <= 1}
                    onClick={() => shiftMonth(-1)}
                  >
                    <ChevronLeft size={16} aria-hidden="true" />
                  </Button>
                  <button
                    type="button"
                    onClick={() => setMode('month')}
                    className="touch-target inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-sm font-semibold text-ink tabular-nums hover:bg-subtle"
                  >
                    <span>{viewYear} 年 {viewMonth} 月</span>
                    <ChevronDown size={14} aria-hidden="true" className="text-dim" />
                  </button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-9"
                    aria-label="下个月"
                    disabled={viewYear >= 9999 && viewMonth >= 12}
                    onClick={() => shiftMonth(1)}
                  >
                    <ChevronRight size={16} aria-hidden="true" />
                  </Button>
                </div>

                <div aria-hidden="true" className="mb-1 grid grid-cols-7 text-center text-xs font-medium text-dim">
                  {WEEKDAYS.map((day) => (
                    <span key={day} className="py-1">{day}</span>
                  ))}
                </div>

                <div role="group" aria-label={`${viewYear}年${viewMonth}月，使用方向键选择日期`} onKeyDown={navigateDays}
                  className="grid grid-cols-7 gap-0.5">
                  {cells.map((cell) => {
                    const selected = cell.iso === value
                    const isToday = cell.iso === todayStr
                    const unavailable = !isValidIsoDate(cell.iso)
                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        aria-label={unavailable ? undefined : date(cell.iso)}
                        aria-pressed={selected}
                        aria-current={isToday ? 'date' : undefined}
                        tabIndex={cell.iso === activeDay ? 0 : -1}
                        disabled={unavailable}
                        onFocus={() => setFocusedDay(cell.iso)}
                        onClick={() => selectDate(cell.iso)}
                        className={cn(
                          'calendar-day grid min-h-9 place-items-center rounded-lg text-sm tabular-nums transition-colors focus-visible:-outline-offset-2 disabled:opacity-55',
                          selected && 'bg-key font-semibold text-key-ink hover:bg-key-hover',
                          !selected && isToday && 'font-semibold text-accent ring-1 ring-inset ring-accent/60 hover:bg-mark',
                          !selected && !isToday && !cell.outside && 'text-ink hover:bg-subtle',
                          !selected && !isToday && cell.outside && 'text-dim hover:bg-subtle',
                        )}
                      >
                        {cell.day}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {mode === 'month' && (
              <div>
                <div className="mb-3 flex items-center justify-between gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-9"
                    aria-label="上一年"
                    disabled={viewYear <= 1}
                    onClick={() => setViewYear((y) => Math.max(1, y - 1))}
                  >
                    <ChevronLeft size={16} aria-hidden="true" />
                  </Button>
                  <button
                    type="button"
                    onClick={() => setMode('year')}
                    className="touch-target inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-sm font-semibold text-ink tabular-nums hover:bg-subtle"
                  >
                    <span>{viewYear} 年</span>
                    <ChevronDown size={14} aria-hidden="true" className="text-dim" />
                  </button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-9"
                    aria-label="下一年"
                    disabled={viewYear >= 9999}
                    onClick={() => setViewYear((y) => Math.min(9999, y + 1))}
                  >
                    <ChevronRight size={16} aria-hidden="true" />
                  </Button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {MONTHS.map((title, idx) => {
                    const monthNum = idx + 1
                    const active = monthNum === viewMonth
                    return (
                      <button
                        key={title}
                        type="button"
                        aria-pressed={active}
                        onClick={() => { setViewMonth(monthNum); setMode('day') }}
                        className={cn(
                          'touch-target min-h-10 rounded-lg border text-sm font-medium transition-colors',
                          active ? 'border-accent/45 bg-mark font-semibold text-accent' : 'border-line bg-panel text-ink hover:bg-subtle',
                        )}
                      >
                        {title}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {mode === 'year' && (
              <div>
                <div className="mb-3 flex items-center justify-between gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-9"
                    aria-label="上一组年份"
                    disabled={decadeStart <= 1}
                    onClick={() => setViewYear((y) => Math.max(1, y - 12))}
                  >
                    <ChevronLeft size={16} aria-hidden="true" />
                  </Button>
                  <span className="text-sm font-semibold text-ink tabular-nums">
                    {years[0]} – {years[years.length - 1]} 年
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-9"
                    aria-label="下一组年份"
                    disabled={decadeStart + 12 > 9999}
                    onClick={() => setViewYear((y) => Math.min(9999, y + 12))}
                  >
                    <ChevronRight size={16} aria-hidden="true" />
                  </Button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {years.map((year) => {
                    const active = year === viewYear
                    return (
                      <button
                        key={year}
                        type="button"
                        aria-pressed={active}
                        onClick={() => { setViewYear(year); setMode('month') }}
                        className={cn(
                          'touch-target min-h-10 rounded-lg border text-sm font-medium tabular-nums transition-colors',
                          active ? 'border-accent/45 bg-mark font-semibold text-accent' : 'border-line bg-panel text-ink hover:bg-subtle',
                        )}
                      >
                        {year}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </Dialog>
      )}
    </>
  )
}
