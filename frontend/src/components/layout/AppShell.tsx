import { LayoutDashboard, Settings, Shirt, Tags } from 'lucide-react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useEffect, useRef } from 'react'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { usePrefsStore } from '@/stores/usePrefsStore'
import { CategoriesProvider } from '@/lib/useCategories'
import { cn } from '@/lib/cn'

const navigation = [
  { path: '/', name: '概览', icon: LayoutDashboard },
  { path: '/wardrobe', name: '衣橱', icon: Shirt },
  { path: '/categories', name: '品类', icon: Tags },
  { path: '/settings', name: '设置', icon: Settings },
]

export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2.5', className)}>
      <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className="size-9 shrink-0">
        <rect width="64" height="64" rx="14" className="fill-canvas" />
        <rect x="18" y="38" width="32" height="10" rx="5" className="fill-brand-1" />
        <rect x="21" y="27" width="32" height="10" rx="5" className="fill-brand-2" />
        <rect x="18" y="16" width="32" height="10" rx="5" className="fill-brand-3" />
      </svg>
      <span translate="no" className="text-[1.05rem] font-bold tracking-[-0.025em]">WearLedger</span>
    </span>
  )
}

// HIG tab bars: navigate only, labels included, no overflow. M3 nav breakpoint: >=840px
// gets the sidebar (expanded), below stays a bottom tab bar (medium/compact).
function Navigation({ mobile = false }: { mobile?: boolean }) {
  return (
    <nav aria-label={mobile ? '底部导航' : '主导航'} className={mobile ? 'mx-auto grid max-w-xl grid-cols-4 px-2 py-1' : 'grid gap-1 px-3'}>
      {navigation.map(({ path, name, icon: Icon }) => (
        <NavLink end={path === '/'} key={path} to={path} className={({ isActive }) => cn(
          'group flex min-h-11 items-center rounded-xl hover:text-ink',
          mobile ? 'flex-col justify-center gap-0.5 py-1 text-[0.6875rem] leading-4' : 'gap-3 px-3 text-sm hover:bg-subtle',
          isActive ? cn('font-semibold text-accent-ink hover:text-accent-ink', !mobile && 'bg-mark hover:bg-mark') : 'font-medium text-dim',
        )}>
          {({ isActive }) => <>
            <span className={cn(
              'grid shrink-0 place-items-center',
              mobile && 'h-7 w-12 rounded-full group-hover:bg-subtle',
              mobile && isActive && 'bg-mark group-hover:bg-mark',
            )}>
              <Icon size={18} strokeWidth={isActive ? 2 : 1.7} aria-hidden="true" />
            </span>
            {name}
          </>}
        </NavLink>
      ))}
    </nav>
  )
}

export function AppShell() {
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  // On first mount leave focus where the browser put it so keyboard users can reach the skip
  // link and navigation; only move focus to the content after an in-app route change.
  const firstRender = useRef(true)

  useEffect(() => {
    const label = navigation.find(({ path }) => pathname === path)?.name
    document.title = label ? label + ' · WearLedger' : 'WearLedger'
    if (firstRender.current) { firstRender.current = false; return }
    main.current?.focus({ preventScroll: true })
  }, [pathname])

  useEffect(() => {
    const controller = new AbortController()
    void usePrefsStore.getState().load(controller.signal)
    return () => {
      controller.abort()
      usePrefsStore.setState({ preferences: null, loadError: '' })
    }
  }, [])

  return (
    <div className="min-h-dvh nav:pl-[232px]">
      <a href="#main" className="sr-only z-[85] rounded-lg bg-panel p-3 text-accent focus:fixed focus:top-2 focus:left-2 focus:not-sr-only">跳到主内容</a>
      <aside className="fixed inset-y-0 left-0 hidden w-[232px] flex-col border-r border-line bg-canvas nav:flex">
        <div className="px-5 pt-7 pb-7"><Brand /></div>
        <Navigation />
        <div className="mt-auto p-4"><ThemeToggle /></div>
      </aside>
      <main ref={main} id="main" tabIndex={-1} className="mx-auto max-w-360 px-4 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-[calc(5.5rem+env(safe-area-inset-bottom))] outline-none sm:px-6 sm:pt-[calc(1.75rem+env(safe-area-inset-top))] nav:px-8 nav:pt-7 nav:pb-10 xl:px-10">
        <CategoriesProvider><Outlet /></CategoriesProvider>
      </main>
      <div className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-panel nav:hidden"><Navigation mobile /></div>
    </div>
  )
}
