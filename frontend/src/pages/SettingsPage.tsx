import { Download, LogOut, Save, UserRound } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useBlocker } from 'react-router-dom'
import { apiResponse, errorMessage } from '@/api/client'
import { PageHeading } from '@/components/layout/PageHeading'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { ErrorState, LoadingState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { useUnsavedChanges } from '@/lib/useUnsavedChanges'
import { useAuthStore } from '@/stores/useAuthStore'
import { usePrefsStore } from '@/stores/usePrefsStore'
import { toast } from '@/stores/useToastStore'
import type { Preferences, ViewMode } from '@/types/api'

function PreferencesForm({ preferences, signingOut }: { preferences: Preferences; signingOut: React.RefObject<boolean> }) {
  const id = useId()
  const [view, setView] = useState(preferences.default_view)
  const [currency, setCurrency] = useState(preferences.currency_symbol)
  const [days, setDays] = useState(String(preferences.idle_warn_days))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dirty = view !== preferences.default_view || currency !== preferences.currency_symbol || days !== String(preferences.idle_warn_days)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => (
    (dirty || busy) && !signingOut.current && currentLocation.pathname !== nextLocation.pathname
  ))
  useUnsavedChanges(dirty || busy)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!currency.trim()) {
      setError('请填写货币符号')
      document.getElementById(id + '-currency')?.focus()
      return
    }
    setBusy(true)
    setError('')
    try {
      await usePrefsStore.getState().save({ default_view: view, currency_symbol: currency.trim(), idle_warn_days: Number(days) })
      const saved = usePrefsStore.getState().preferences
      if (saved) {
        setView(saved.default_view)
        setCurrency(saved.currency_symbol)
        setDays(String(saved.idle_warn_days))
      }
      toast('偏好已保存')
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <form onSubmit={(event) => void save(event)} className="space-y-4">
        <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor={id + '-view'} className="form-label">衣橱默认视图</label>
            <Select id={id + '-view'} label="衣橱默认视图" value={view} disabled={busy}
              onChange={(value) => setView(value as ViewMode)} options={[{ label: '画廊', value: 'gallery' }, { label: '表格', value: 'table' }]} />
          </div>
          <div>
            <label htmlFor={id + '-currency'} className="form-label">货币符号</label>
            <Input id={id + '-currency'} name="currency_symbol" value={currency} onChange={(event) => setCurrency(event.target.value)} required />
          </div>
          <div>
            <label htmlFor={id + '-days'} className="form-label">闲置提醒天数</label>
            <Input id={id + '-days'} name="idle_warn_days" type="number" min={1} max={Number.MAX_SAFE_INTEGER} step={1} inputMode="numeric"
              value={days} onChange={(event) => setDays(event.target.value)} required />
          </div>
        </fieldset>
        {error && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{error}</p>}
        <div className="flex justify-end">
          <Button variant="primary" type="submit" busy={busy}>
            {!busy && <Save size={16} aria-hidden="true" />}{busy ? '保存中…' : '保存偏好'}
          </Button>
        </div>
      </form>
      {blocker.state === 'blocked' && <ConfirmDialog title="离开设置？" description="离开后会丢失尚未保存的偏好。"
        action="离开设置" onClose={() => { if (blocker.state === 'blocked') blocker.reset() }} onConfirm={() => blocker.proceed()} />}
    </>
  )
}

export default function SettingsPage() {
  const preferences = usePrefsStore((state) => state.preferences)
  const prefsError = usePrefsStore((state) => state.loadError)
  const user = useAuthStore((state) => state.user)
  const [download, setDownload] = useState<'csv' | 'json'>()
  const [confirmLogout, setConfirmLogout] = useState(false)
  const signingOut = useRef(false)
  const retry = useRef<AbortController | null>(null)
  useEffect(() => () => retry.current?.abort(), [])

  function retryPreferences() {
    retry.current?.abort()
    const controller = new AbortController()
    retry.current = controller
    void usePrefsStore.getState().load(controller.signal)
  }

  async function exportData(format: 'csv' | 'json') {
    setDownload(format)
    try {
      const response = await apiResponse('/export/' + format)
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = 'wearledger.' + format
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast(`${format.toUpperCase()} 下载已开始`)
    } catch (error) {
      toast(errorMessage(error), 'error')
    } finally {
      setDownload(undefined)
    }
  }

  return (
    <>
      <PageHeading title="设置" />
      <div className="max-w-4xl space-y-5">
        <section aria-labelledby="prefs-settings">
          <Card className="p-4 sm:p-6">
            <h2 id="prefs-settings" className="mb-4 text-lg font-semibold">衣橱偏好</h2>
            {preferences ? <PreferencesForm preferences={preferences} signingOut={signingOut} />
              : prefsError ? <ErrorState message={prefsError} retry={retryPreferences} /> : <LoadingState label="正在加载偏好…" />}
          </Card>
        </section>

        <section aria-labelledby="theme-settings">
          <Card className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-6">
            <div>
              <h2 id="theme-settings" className="text-lg font-semibold">界面主题</h2>
              <p className="mt-1 text-sm leading-6 text-dim">主题会立即应用，并保存在当前浏览器。</p>
            </div>
            <ThemeToggle labels />
          </Card>
        </section>

        <section aria-labelledby="export-settings">
          <Card className="space-y-3 p-4 sm:p-6">
            <h2 id="export-settings" className="text-lg font-semibold">数据导出</h2>
            <div className="data-row flex flex-wrap items-center justify-between gap-3 pb-3">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold">衣物清单</h3>
                <p className="mt-1 text-sm leading-6 text-dim">CSV 包含衣物资料和成本数据，可用表格软件打开。</p>
              </div>
              <Button disabled={!!download} busy={download === 'csv'} onClick={() => void exportData('csv')}>
                {download !== 'csv' && <Download size={16} aria-hidden="true" />}{download === 'csv' ? '导出中…' : '下载 CSV'}
              </Button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold">数据备份</h3>
                <p className="mt-1 text-sm leading-6 text-dim">JSON 包含品类、衣物资料、穿着记录和偏好。</p>
              </div>
              <Button disabled={!!download} busy={download === 'json'} onClick={() => void exportData('json')}>
                {download !== 'json' && <Download size={16} aria-hidden="true" />}{download === 'json' ? '导出中…' : '下载 JSON'}
              </Button>
            </div>
          </Card>
        </section>

        <section aria-labelledby="session-settings">
          <Card className="flex flex-wrap items-end justify-between gap-4 p-4 sm:p-6">
            <div className="min-w-0">
              <h2 id="session-settings" className="text-lg font-semibold">当前会话</h2>
              {user && <p className="mt-2 flex items-center gap-2 text-sm text-dim wrap-anywhere">
                <UserRound size={16} aria-hidden="true" className="shrink-0" /><span>已登录账号 <strong className="font-semibold text-ink">{user.username}</strong></span>
              </p>}
            </div>
            <Button variant="danger" onClick={() => setConfirmLogout(true)}><LogOut size={16} aria-hidden="true" />退出登录</Button>
          </Card>
        </section>
      </div>
      {confirmLogout && <ConfirmDialog title="退出登录？" description="再次访问衣橱时，需要重新登录。请先保存正在编辑的偏好。"
        action="退出登录" onClose={() => setConfirmLogout(false)} onConfirm={async () => {
          signingOut.current = true
          try { await useAuthStore.getState().signOut() } finally { signingOut.current = false }
        }} />}
    </>
  )
}
