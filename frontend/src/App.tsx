import { lazy, Suspense, useEffect } from 'react'
import { createBrowserRouter, Navigate, Outlet, RouterProvider, ScrollRestoration, useLocation } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { ReauthDialog } from '@/components/auth/ReauthDialog'
import { ErrorState, LoadingState } from '@/components/ui/EmptyState'
import { ToastContainer } from '@/components/ui/ToastContainer'
import { TooltipProvider } from '@/components/ui/Tooltip'
import { useAuthStore, watchSession } from '@/stores/useAuthStore'
import { watchTheme } from '@/stores/usePrefsStore'
import LoginPage from '@/pages/LoginPage'

const OverviewPage = lazy(() => import('@/pages/OverviewPage'))
const WardrobePage = lazy(() => import('@/pages/WardrobePage'))
const CategoriesPage = lazy(() => import('@/pages/CategoriesPage'))
const SettingsPage = lazy(() => import('@/pages/SettingsPage'))

function AuthGate() {
  const { pathname, search } = useLocation()
  const phase = useAuthStore((state) => state.phase)
  const error = useAuthStore((state) => state.error)
  const user = useAuthStore((state) => state.user)
  const reauthRequired = useAuthStore((state) => state.reauthRequired)

  if (!user && phase === 'loading') return <main className="grid min-h-dvh place-items-center"><LoadingState label="正在检查会话…" /></main>
  if (!user && phase === 'error') return <main className="grid min-h-dvh place-items-center"><ErrorState message={error} retry={() => void useAuthStore.getState().bootstrap()} /></main>
  if (pathname !== '/login' && !user) return <Navigate to="/login" replace state={{ from: pathname + search }} />
  return (
    <>
      <ScrollRestoration storageKey="wearledger-scroll" />
      <Suspense fallback={<LoadingState />}><Outlet /></Suspense>
      {user && reauthRequired && <ReauthDialog username={user.username} />}
    </>
  )
}

const router = createBrowserRouter([
  {
    element: <AuthGate />,
    children: [
      { path: '/login', element: <LoginPage /> },
      {
        element: <AppShell />,
        children: [
          { index: true, element: <OverviewPage /> },
          { path: 'wardrobe', element: <WardrobePage /> },
          { path: 'categories', element: <CategoriesPage /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: '*', element: <Navigate to="/" replace /> },
        ],
      },
    ],
  },
])

export default function App() {
  useEffect(() => {
    void useAuthStore.getState().bootstrap()
    const stopTheme = watchTheme()
    const stopSession = watchSession()
    return () => { stopTheme(); stopSession() }
  }, [])

  return (
    <TooltipProvider delayDuration={400}>
      <RouterProvider router={router} />
      <ToastContainer />
    </TooltipProvider>
  )
}
