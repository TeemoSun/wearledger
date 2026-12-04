import { Download, LogOut, Save, UserRound } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useBlocker } from 'react-router-dom'
import { apiResponse, errorMessage } from '@/api/client'
import { AISettingsCard } from '@/components/settings/AISettingsCard'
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
import { version } from '../../package.json'
import type { Preferences, ViewMode } from '@/types/api'

function PreferencesForm({ preferences, signingOut }: { preferences: Preferences; signingOut: React.RefObject<boolean> }) {
  const id = useId()
  const [view, setView] = useState(preferences.default_view)
  const [currency, setCurrency] = useState(preferences.currency_symbol)
  const [days, setDays] = useState(String(preferences.idle_warn_days))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [invalid, setInvalid] = useState<'currency' | 'days'>()
  const controlError = (field: 'currency' | 'days') => ({
    'aria-invalid': invalid === field,
    'aria-describedby': invalid === field ? id + '-' + field + '-error' : undefined,
  })
  const dirty = view !== preferences.default_view || currency !== preferences.currency_symbol || days !== String(preferences.idle_warn_days)
  const reauthRequired = useAuthStore((state) => state.reauthRequired)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => (
    !!useAuthStore.getState().user && (dirty || busy) && !signingOut.current && currentLocation.pathname !== nextLocation.pathname
  ))
  useUnsavedChanges(dirty || busy)
  useEffect(() => {
    if (reauthRequired && blocker.state === 'blocked') blocker.reset()
  }, [blocker, reauthRequired])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const idleDays = Number(days)
    if (!currency.trim() || !Number.isSafeInteger(idleDays) || idleDays <= 0) {
      const field = currency.trim() ? 'days' : 'currency'
      setInvalid(field)
      requestAnimationFrame(() => document.getElementById(id + '-' + field)?.focus())
      return
    }
    setInvalid(undefined)
    setBusy(true)
    setError('')
    try {
      await usePrefsStore.getState().save({ default_view: view, currency_symbol: currency.trim(), idle_warn_days: idleDays })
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
      <form noValidate onSubmit={(event) => void save(event)} className="space-y-4">
        {/* Three short fields: view (Select), currency symbol (1–3 chars), idle days (number). The
            narrow middle column signals "short answer" and keeps the row rhythm. */}
        <fieldset disabled={busy} className="grid gap-x-3 gap-y-4 min-[420px]:grid-cols-[minmax(0,1fr)_7.5rem] sm:grid-cols-[minmax(0,1fr)_8rem_minmax(0,1fr)]">
          <div>
            <label htmlFor={id + '-view'} className="form-label">衣橱默认视图 <span aria-hidden="true" className="text-danger">*</span></label>
            <Select id={id + '-view'} label="衣橱默认视图" required value={view} disabled={busy}
              onChange={(value) => setView(value as ViewMode)} options={[{ label: '画廊', value: 'gallery' }, { label: '表格', value: 'table' }]} />
          </div>
          <div>
            <label htmlFor={id + '-currency'} className="form-label">货币符号 <span aria-hidden="true" className="text-danger">*</span></label>
            <Input id={id + '-currency'} name="currency_symbol" value={currency} onChange={(event) => { setCurrency(event.target.value); if (invalid === 'currency') setInvalid(undefined) }}
              required {...controlError('currency')} />
            {invalid === 'currency' && <p id={id + '-currency-error'} role="alert" className="mt-1 text-sm text-danger">请填写货币符号。</p>}
          </div>
          <div>
            <label htmlFor={id + '-days'} className="form-label">闲置提醒天数 <span aria-hidden="true" className="text-danger">*</span></label>
            <Input id={id + '-days'} name="idle_warn_days" type="number" min={1} max={Number.MAX_SAFE_INTEGER} step={1} inputMode="numeric"
              value={days} onChange={(event) => { setDays(event.target.value); if (invalid === 'days') setInvalid(undefined) }}
              required {...controlError('days')} />
            {invalid === 'days' && <p id={id + '-days-error'} role="alert" className="mt-1 text-sm text-danger">请输入大于零的整数天数。</p>}
          </div>
        </fieldset>
        {error && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{error}</p>}
        {/* Save sits under the fields it affects, on the same leading edge (HIG: proximity). */}
        <div className="flex">
          <Button variant="primary" type="submit" busy={busy}>
            {!busy && <Save size={16} aria-hidden="true" />}{busy ? '保存中…' : '保存偏好'}
          </Button>
        </div>
      </form>
      {!reauthRequired && blocker.state === 'blocked' && <ConfirmDialog title="离开设置？" description="离开后会丢失尚未保存的偏好。"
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

        <AISettingsCard />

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
            <div className="data-row grid gap-3 pb-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold">衣物清单</h3>
                <p className="mt-1 text-sm leading-6 text-dim">CSV 包含衣物资料和成本数据，可用表格软件打开。</p>
              </div>
              <Button className="justify-self-start sm:min-w-48" disabled={!!download} busy={download === 'csv'} onClick={() => void exportData('csv')}>
                {download !== 'csv' && <Download size={16} aria-hidden="true" />}{download === 'csv' ? '导出中…' : '导出衣物清单（CSV）'}
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold">完整数据</h3>
                <p className="mt-1 text-sm leading-6 text-dim">JSON 包含品类、衣物资料、穿着记录和偏好（不含图片文件），会保存到浏览器的下载位置。</p>
              </div>
              <Button className="justify-self-start sm:min-w-48" disabled={!!download} busy={download === 'json'} onClick={() => void exportData('json')}>
                {download !== 'json' && <Download size={16} aria-hidden="true" />}{download === 'json' ? '导出中…' : '导出完整数据（JSON）'}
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
              <p className="mt-2 text-xs text-dim wrap-anywhere">界面版本 {version}{preferences?.time_zone ? `　统计时区 ${preferences.time_zone}` : ''}</p>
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
