import { LogIn } from 'lucide-react'
import { useId, useRef, useState, type FormEvent } from 'react'
import { ApiError, errorMessage } from '@/api/client'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Input } from '@/components/ui/Input'
import { useAuthStore } from '@/stores/useAuthStore'

export function ReauthDialog({ username }: { username: string }) {
  const id = useId()
  const password = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ message: string; credentials: boolean }>()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !password.current?.value) return
    setBusy(true)
    setError(undefined)
    try {
      await useAuthStore.getState().signIn(username, password.current.value)
    } catch (error) {
      const credentials = error instanceof ApiError && error.status === 401
      setError({ message: errorMessage(error), credentials })
      if (credentials) requestAnimationFrame(() => password.current?.focus())
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title="会话已过期" description="请重新输入密码以继续编辑。返回登录页会丢弃未保存的内容。" size="small" priority busy={busy}>
      <form onSubmit={(event) => void submit(event)} className="space-y-4 p-4 sm:p-6">
        <div>
          <label className="form-label" htmlFor={id + '-username'}>当前账号</label>
          <Input id={id + '-username'} name="username" autoComplete="username" value={username} readOnly />
        </div>
        <div>
          <label className="form-label" htmlFor={id + '-password'}>密码</label>
          <Input ref={password} id={id + '-password'} name="password" type="password" autoComplete="current-password"
            required readOnly={busy} onChange={() => setError(undefined)}
            aria-invalid={error?.credentials} aria-describedby={error?.credentials ? id + '-error' : undefined} />
        </div>
        {error && <p id={id + '-error'} role="alert" className="rounded-lg bg-danger-bg p-2.5 text-sm text-danger">{error.message}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button disabled={busy} onClick={() => useAuthStore.getState().clearExpiredSession()}>返回登录页</Button>
          <Button variant="primary" type="submit" busy={busy}>
            {!busy && <LogIn size={16} aria-hidden="true" />}{busy ? '登录中…' : '重新登录'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
