import { Cable, Save } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { errorMessage } from '@/api/client'
import { aiSettingsPath, saveAISettings, testAISettings, type AISettings, type ReasoningEffort } from '@/api/ai'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ErrorState, LoadingState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { useApiData } from '@/lib/useApiData'
import type { DraftState } from '@/lib/useUnsavedChanges'

const efforts = [
  { value: 'low', label: '低' },
  { value: 'high', label: '中等' },
  { value: 'max', label: '最高' },
]

function ModelForm({ initial, draft }: { initial: AISettings; draft: DraftState }) {
  const [saved, setSaved] = useState(initial)
  const [endpoint, setEndpoint] = useState(initial.base_url)
  const [model, setModel] = useState(initial.model || 'glm-5.3-flash')
  const [effort, setEffort] = useState<ReasoningEffort>(initial.effort)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState<'save' | 'test'>()
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()
  const form = useRef<HTMLFormElement>(null)
  const { update } = draft
  const dirty = endpoint !== saved.base_url || model !== (saved.model || 'glm-5.3-flash') || effort !== saved.effort || key !== ''
  useEffect(() => update({ dirty }), [dirty, update])
  const canKeepKey = saved.configured && endpoint.trim().replace(/\/+$/, '') === saved.base_url
  const enabled = !busy && Boolean(endpoint.trim() && model.trim() && (key.trim() || canKeepKey))

  async function apply(action: 'save' | 'test') {
    if (!enabled || draft.current.current.busy || !form.current?.reportValidity()) return
    const input = { base_url: endpoint, model, effort, api_key: key }
    setNotice(undefined)
    setBusy(action)
    update({ busy: true })
    try {
      if (action === 'test') {
        await testAISettings(input)
        setNotice({ text: '连接成功，模型可以读取测试图片。' })
      } else {
        const result = await saveAISettings(input)
        setSaved(result)
        setEndpoint(result.base_url)
        setModel(result.model)
        setKey('')
        setNotice({ text: '视觉模型设置已保存。' })
      }
    } catch (error) {
      setNotice({ text: errorMessage(error), error: true })
    } finally {
      setBusy(undefined)
      update({ busy: false })
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void apply('save')
  }

  return <form ref={form} className="space-y-4" onSubmit={submit} onChange={() => setNotice(undefined)}>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="min-w-0 sm:col-span-2">
        <label htmlFor="ai-api-base" className="form-label">API 基础地址</label>
        <Input id="ai-api-base" name="base_url" type="url" placeholder="https://example.com/v1" autoComplete="off" spellCheck={false}
          value={endpoint} onChange={(event) => setEndpoint(event.target.value)} disabled={!!busy} required />
      </div>
      <div className="min-w-0">
        <label htmlFor="ai-model-name" className="form-label">模型名称</label>
        <Input id="ai-model-name" name="model" value={model} onChange={(event) => setModel(event.target.value)}
          autoComplete="off" spellCheck={false} disabled={!!busy} required />
      </div>
      <div className="min-w-0">
        <label htmlFor="ai-model-effort" className="form-label">推理强度</label>
        <Select id="ai-model-effort" name="effort" label="推理强度" value={effort} options={efforts} disabled={!!busy}
          onChange={(value) => { setEffort(value as ReasoningEffort); setNotice(undefined) }} />
      </div>
      <div className="min-w-0 sm:col-span-2">
        <label htmlFor="ai-provider-key" className="form-label">API Key</label>
        <Input id="ai-provider-key" name="api_key" type="password" autoComplete="new-password" spellCheck={false}
          value={key} onChange={(event) => setKey(event.target.value)} disabled={!!busy}
          placeholder={canKeepKey ? '已保存，留空可沿用' : '输入模型服务的 API Key'} required={!canKeepKey}
          aria-describedby={saved.has_key && !saved.configured ? 'ai-provider-key-warning' : undefined} />
        {saved.has_key && !saved.configured && <p id="ai-provider-key-warning" className="mt-2 text-sm text-caution">
          原有 API Key 已无法解密，请重新填写并保存。
        </p>}
      </div>
    </div>
    <p className="text-xs leading-5 text-dim">AI 录入会将处理用的照片发送给此模型服务。每次请求的输出上限为 {saved.max_tokens.toLocaleString('zh-CN')} tokens。</p>
    {notice && <p role={notice.error ? 'alert' : 'status'} className={notice.error ? 'text-sm text-danger' : 'text-sm text-positive'}>{notice.text}</p>}
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="secondary" onClick={() => void apply('test')} disabled={!enabled} busy={busy === 'test'}>
        {busy !== 'test' && <Cable size={16} aria-hidden="true" />}{busy === 'test' ? '正在测试…' : '测试连接'}
      </Button>
      <Button type="submit" variant="primary" disabled={!enabled} busy={busy === 'save'}>
        {busy !== 'save' && <Save size={16} aria-hidden="true" />}{busy === 'save' ? '保存中…' : '保存模型设置'}
      </Button>
    </div>
  </form>
}

export function AISettingsCard({ draft }: { draft: DraftState }) {
  const settings = useApiData<AISettings>(aiSettingsPath)
  const section = useRef<HTMLElement>(null)
  const { hash } = useLocation()
  useEffect(() => {
    if (hash === '#ai-settings') section.current?.scrollIntoView({ block: 'start' })
  }, [hash])
  return <section ref={section} aria-labelledby="ai-settings" className="scroll-mt-4">
    <Card className="rounded-2xl p-4 sm:p-6">
      <h2 id="ai-settings" className="mb-4 text-base font-semibold">AI 录入模型</h2>
      {settings.data ? <ModelForm initial={settings.data} draft={draft} />
        : settings.error ? <ErrorState message={settings.error} retry={settings.reload} />
        : <LoadingState label="正在加载模型设置…" />}
    </Card>
  </section>
}
