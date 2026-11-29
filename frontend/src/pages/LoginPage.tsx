import { Eye, EyeOff, LogIn } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { errorMessage } from '@/api/client'
import { Brand } from '@/components/layout/AppShell'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { useAuthStore } from '@/stores/useAuthStore'

export default function LoginPage() {
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const user = useAuthStore((state) => state.user)
  const location = useLocation()
  useEffect(() => { document.title = '登录 · WearLedger' }, [])
  const from: unknown = location.state?.from
  const destination = typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && !from.startsWith('/login') ? from : '/'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await useAuthStore.getState().signIn(String(values.get('username')), String(values.get('password')))
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  if (user) return <Navigate to={destination} replace />

  return (
    <main className="relative grid min-h-dvh place-items-center bg-canvas px-4 pt-24 pb-10">
      <div className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 sm:right-6"><ThemeToggle /></div>
      <Card className="w-full max-w-md">
        <div className="border-b border-line p-6 sm:px-8"><Brand /></div>
        <div className="px-6 py-7 sm:px-8 sm:py-9">
          <h1 className="text-3xl font-bold tracking-[-0.03em]">登录衣橱</h1>
          <p className="mt-2 text-sm leading-6 text-dim">查看你的衣物、穿着记录与花费。</p>
          <form onSubmit={(event) => void submit(event)} className="mt-7 space-y-5">
            <div>
              <label htmlFor="username" className="form-label">用户名</label>
              <Input id="username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required aria-describedby={error ? 'login-error' : undefined} />
            </div>
            <div>
              <label htmlFor="password" className="form-label">密码</label>
              <div className="relative">
                <Input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required className="pr-12" aria-describedby={error ? 'login-error' : undefined} />
                <Button variant="ghost" size="icon" className="absolute inset-y-0 right-0" aria-label={showPassword ? '隐藏密码' : '显示密码'} onClick={() => setShowPassword((value) => !value)}>
                  {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                </Button>
              </div>
            </div>
            {error && <p id="login-error" role="alert" className="rounded-lg bg-danger-bg px-3 py-2.5 text-sm text-danger">{error}</p>}
            <Button type="submit" variant="primary" busy={busy} className="w-full">
              {!busy && <LogIn size={16} aria-hidden="true" />}{busy ? '登录中…' : '登录'}
            </Button>
          </form>
        </div>
      </Card>
    </main>
  )
}
