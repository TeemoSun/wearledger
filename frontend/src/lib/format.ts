const countFormat = new Intl.NumberFormat('zh-CN')
const moneyFormat = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeZone: 'UTC' })

export const number = (value: number) => countFormat.format(value)
export const money = (value: number | null, symbol: string) =>
  value === null ? '—' : symbol + moneyFormat.format(value)
export const date = (value: string | null) =>
  value ? dateFormat.format(new Date(value + 'T00:00:00Z')) : '—'

export const HEX_COLOR = /^#[\da-f]{3}(?:[\da-f]{3})?$/i

export function isValidIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  if (y < 1 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return false
  const dt = new Date(0)
  dt.setUTCFullYear(y, m - 1, d)
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

export function today(timeZone: string) {
  // The Swedish ISO-style date format keeps month and day zero-padded.
  return new Intl.DateTimeFormat('sv-SE', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    timeZone: timeZone === 'Local' ? undefined : timeZone,
  }).format(new Date())
}
