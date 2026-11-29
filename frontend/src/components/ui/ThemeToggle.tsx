import { Monitor, Moon, Sun } from 'lucide-react'
import { usePrefsStore, type Theme } from '@/stores/usePrefsStore'
import { Tooltip } from './Tooltip'

const options = [
  { value: 'light', label: '浅色', icon: Sun },
  { value: 'dark', label: '深色', icon: Moon },
  { value: 'system', label: '跟随系统', icon: Monitor },
] as const satisfies ReadonlyArray<{ value: Theme; label: string; icon: typeof Sun }>

export function ThemeToggle({ labels = false }: { labels?: boolean }) {
  const theme = usePrefsStore((state) => state.theme)
  const setTheme = usePrefsStore((state) => state.setTheme)

  return (
    <div role="group" aria-label={labels ? '界面主题' : '快速切换界面主题'} className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-lg border border-line bg-panel p-0.5">
      {options.map(({ value, label, icon: Icon }) => (
        <Tooltip key={value} label={label}>
          <button type="button" aria-label={label} aria-pressed={theme === value} onClick={() => setTheme(value)} className={labels ? "choice px-2.5" : "choice touch-square px-2.5"}>
            <Icon size={16} aria-hidden="true" />{labels && label}
          </button>
        </Tooltip>
      ))}
    </div>
  )
}
