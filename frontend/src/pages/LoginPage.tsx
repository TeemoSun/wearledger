import { Eye, EyeOff, LogIn } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { ApiError, errorMessage } from '@/api/client'
import { Brand } from '@/components/layout/AppShell'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { useAuthStore } from '@/stores/useAuthStore'

export default function LoginPage() {
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ message: string; field?: 'username' | 'password' | 'credentials' }>()
  const errorSummary = useRef<HTMLParagraphElement>(null)
  const username = useRef<HTMLInputElement>(null)
  const password = useRef<HTMLInputElement>(null)
  function controlError(field: 'username' | 'password') {
    const invalid = error?.field === field || error?.field === 'credentials'
    return { 'aria-invalid': invalid, 'aria-describedby': invalid ? 'login-error' : undefined }
  }
  const user = useAuthStore((state) => state.user)
  const location = useLocation()
  useEffect(() => { document.title = '登录 · WearLedger' }, [])
  const from: unknown = location.state?.from
  const destination = typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && !from.startsWith('/login') ? from : '/'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const values = new FormData(event.currentTarget)
    const name = String(values.get('username') ?? '').trim()
    const secret = String(values.get('password') ?? '')
    if (!name || !secret) {
      setError(name ? { message: '请输入密码。', field: 'password' } : { message: '请输入用户名。', field: 'username' })
      requestAnimationFrame(() => (name ? password : username).current?.focus())
      return
    }
    setBusy(true)
    setError(undefined)
    try {
      await useAuthStore.getState().signIn(name, secret)
    } catch (error) {
      const wrongCredentials = error instanceof ApiError && error.status === 401
      setError({ message: errorMessage(error), field: wrongCredentials ? 'credentials' : undefined })
      requestAnimationFrame(() => (wrongCredentials ? password.current : errorSummary.current)?.focus())
    } finally {
      setBusy(false)
    }
  }

  if (user) return <Navigate to={destination} replace />

  return (
    <main className="relative grid min-h-dvh place-items-center bg-canvas px-4 pt-16 pb-10 sm:pt-24">
      <div className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 sm:right-6"><ThemeToggle /></div>
      <Card className="w-full max-w-md">
        <div className="px-6 pt-6 sm:px-8 sm:pt-8"><Brand /></div>
        <div className="px-6 pt-4 pb-7 sm:px-8 sm:pt-5 sm:pb-9">
          <h1 className="text-2xl font-bold tracking-[-0.03em] sm:text-3xl">登录衣橱</h1>
          <p className="mt-1.5 text-sm leading-6 text-dim sm:mt-2">查看你的衣物、穿着记录与花费。</p>
          <form noValidate onChange={() => { if (error?.field) setError(undefined) }} onSubmit={(event) => void submit(event)} className="mt-5 space-y-4 sm:mt-7 sm:space-y-5">
            <div>
              <label htmlFor="username" className="form-label">用户名 <span aria-hidden="true" className="text-danger">*</span></label>
              <Input ref={username} id="username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required {...controlError('username')} />
            </div>
            <div>
              <label htmlFor="password" className="form-label">密码 <span aria-hidden="true" className="text-danger">*</span></label>
              <div className="relative">
                <Input ref={password} id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required className="pr-12" {...controlError('password')} />
                <Button variant="ghost" size="icon" className="absolute inset-y-0 right-0" aria-label={showPassword ? '隐藏密码' : '显示密码'} onClick={() => setShowPassword((value) => !value)}>
                  {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                </Button>
              </div>
            </div>
            {error && <p ref={errorSummary} tabIndex={-1} id="login-error" role="alert" className="rounded-lg bg-danger-bg px-3 py-2.5 text-sm text-danger">{error.message}</p>}
            <Button type="submit" variant="primary" busy={busy} className="w-full">
              {!busy && <LogIn size={16} aria-hidden="true" />}{busy ? '登录中…' : '登录'}
            </Button>
          </form>
        </div>
      </Card>
    </main>
  )
}
