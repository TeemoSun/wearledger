import { Eye, EyeOff } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { ApiError, errorMessage } from '@/api/client'
import coatImage from '@/assets/garment-previews/coat.webp'
import { Brand } from '@/components/layout/AppShell'
import { Button } from '@/components/ui/Button'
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
    <main className="relative grid min-h-dvh place-items-center bg-canvas px-6 pt-20 pb-10 sm:px-10">
      <div className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 sm:right-6"><ThemeToggle /></div>
      <div className="grid w-full max-w-sm items-center lg:max-w-4xl lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-20">
        <div aria-hidden="true" className="hidden lg:grid lg:aspect-4/5 lg:place-items-center lg:overflow-hidden lg:rounded-[28px] lg:bg-rail">
          <img src={coatImage} alt="" width={480} height={640} className="size-[84%] object-contain" />
        </div>
        <div className="min-w-0">
          <Brand />
          <h1 className="mt-5 text-[1.375rem]/7 font-bold tracking-[-0.01em] lg:mt-6 lg:text-2xl/8 lg:tracking-normal">登录衣橱</h1>
          <form noValidate onChange={() => { if (error?.field) setError(undefined) }} onSubmit={(event) => void submit(event)} className="mt-6 space-y-4 sm:space-y-5">
            <div>
              <label htmlFor="username" className="form-label">用户名 <span aria-hidden="true" className="text-danger">*</span></label>
              <Input ref={username} id="username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required {...controlError('username')} />
            </div>
            <div>
              <label htmlFor="password" className="form-label">密码 <span aria-hidden="true" className="text-danger">*</span></label>
              <div className="relative">
                <Input ref={password} id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required className="pr-12" {...controlError('password')} />
                <Button variant="ghost" size="icon" className="absolute inset-y-0 right-0 h-full rounded-r-input" aria-label={showPassword ? '隐藏密码' : '显示密码'} onClick={() => setShowPassword((value) => !value)}>
                  {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                </Button>
              </div>
            </div>
            {error && <p ref={errorSummary} tabIndex={-1} id="login-error" role="alert" className="rounded-lg bg-danger-bg px-3 py-2.5 text-sm text-danger">{error.message}</p>}
            {/* M3 large button (56dp) — the page's single primary action. */}
            <Button type="submit" variant="primary" size="large" busy={busy} className="w-full">
              {busy ? '登录中…' : '登录'}
            </Button>
          </form>
        </div>
      </div>
    </main>
  )
}
