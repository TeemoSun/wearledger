import { Pencil, Plus, ScanLine, Upload, ZoomIn } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { api, errorMessage } from '@/api/client'
import { addWear, uploadGarmentImage } from '@/api/garments'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { DatePicker } from '@/components/ui/DatePicker'
import { Dialog } from '@/components/ui/Dialog'
import { ErrorState, LoadingState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { Tab, TabList, TabPanel, Tabs } from '@/components/ui/Tabs'
import { cn } from '@/lib/cn'
import { date, HEX_COLOR, money, number } from '@/lib/format'
import { useApiData } from '@/lib/useApiData'
import { useAppToday } from '@/lib/useAppToday'
import type { DraftState } from '@/lib/useUnsavedChanges'
import { usePrefsStore } from '@/stores/usePrefsStore'
import { toast } from '@/stores/useToastStore'
import type { Category, GarmentDetail, WearLog } from '@/types/api'
import { GarmentImage } from './GarmentImage'
import { SeasonBadges, StatusBadge } from './GarmentBadges'
import { ImagePicker } from './ImagePicker'
import { GarmentCutoutDialog } from './GarmentCutoutDialog'

const fields = [
  ['brand', '品牌'], ['size', '尺码'], ['color', '颜色'], ['material', '材质'],
  ['storage_location', '存放位置'], ['purchase_channel', '购入渠道'],
] as const

const notes = [['care_notes', '护理说明'], ['notes', '备注']] as const
const sectionTitle = 'text-xs font-semibold tracking-wide text-dim'
const tabClass = 'touch-target relative -mb-px min-h-10 px-1 pb-2.5 pt-2 text-sm font-medium text-dim transition-colors hover:text-ink focus-visible:rounded-t-md focus-visible:-outline-offset-2 after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full after:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-ink data-[state=active]:after:bg-ink'

interface DetailProps {
  id: number
  revision: number
  categories: Category[]
  draft: DraftState
  onClose: () => void
  onEdit: (garment: GarmentDetail, discard: () => void) => void
  onChanged: () => void
  onDeleted: () => void
}

type Confirmation = { type: 'garment' } | { type: 'image' } | { type: 'wear'; log: WearLog }

function Metrics({ values, className, valueClassName }: { values: string[][]; className: string; valueClassName?: string }) {
  return <dl className={className}>
    {values.map(([label, value]) => <div key={label} className="min-w-0">
      <dt className="text-xs leading-5 text-dim">{label}</dt>
      <dd className={cn('font-semibold wrap-anywhere text-ink tabular-nums', valueClassName)}>{value}</dd>
    </div>)}
  </dl>
}

export function GarmentDetailDialog({ id, revision, categories, draft, onClose, onEdit, onChanged, onDeleted }: DetailProps) {
  const path = `/garments/${id}`
  const [action, setAction] = useState('')
  const [zoom, setZoom] = useState(false)
  const [cutout, setCutout] = useState<GarmentDetail>()
  const busy = draft.busy
  const [actionError, setActionError] = useState('')
  const defaultToday = useAppToday()
  const [file, setFile] = useState<File | null>(null)
  const [wearDate, setWearDate] = useState(defaultToday)
  const [note, setNote] = useState('')
  const [page, setPage] = useState(1)
  const [activeTab, setActiveTab] = useState<'wear' | 'info'>('wear')
  const [tabSlide, setTabSlide] = useState<'left' | 'right'>()
  const tabListRef = useRef<HTMLDivElement>(null)
  const [indicator, setIndicator] = useState({ left: 0, width: 0, ready: false })
  const { data, error, loading, reload } = useApiData<GarmentDetail>(path + '?wear_page=' + page, revision, 'previous-query')
  const [confirmation, setConfirmation] = useState<Confirmation>()
  const formId = useId()
  const currency = usePrefsStore((state) => state.preferences?.currency_symbol ?? '¥')
  const category = categories.find((item) => item.id === data?.category_id)
  const disabled = busy || loading

  useLayoutEffect(() => {
    const list = tabListRef.current
    const activeEl = list?.querySelector<HTMLElement>(`[data-tab="${activeTab}"]`)
    if (!activeEl) return
    setIndicator({ left: activeEl.offsetLeft, width: activeEl.offsetWidth, ready: true })
  }, [activeTab, Boolean(data)])

  function setBusy(next: string) {
    setAction(next)
    draft.update({ busy: Boolean(next) })
  }

  function changeFile(next: File | null) {
    setFile(next)
    draft.update({ dirty: Boolean(next || wearDate !== defaultToday || note) })
  }

  function discard() {
    setFile(null)
    setWearDate(defaultToday)
    setNote('')
    setActionError('')
  }

  function updated(message: string) {
    reload()
    onChanged()
    toast(message)
  }

  async function recordWear(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy('wear')
    setActionError('')
    try {
      await addWear(id, { worn_date: wearDate, note: note.trim() })
      setWearDate(defaultToday)
      setNote('')
      draft.update({ dirty: file !== null })
      setPage(1)
      updated('已记录穿着')
    } catch (error) {
      setActionError(errorMessage(error))
    } finally {
      setBusy('')
    }
  }

  async function upload() {
    if (!file) return
    setBusy('image')
    setActionError('')
    try {
      await uploadGarmentImage(id, file)
      changeFile(null)
      updated('图片已更新')
    } catch (error) {
      setActionError(errorMessage(error))
    } finally {
      setBusy('')
    }
  }


  const confirmCopy = confirmation?.type === 'garment'
    ? { title: '删除衣物？', description: `“${data?.name}”的资料、图片和穿着记录都会永久删除。`, action: '删除衣物' }
    : confirmation?.type === 'image'
      ? { title: '删除图片？', description: '这张衣物图片将从衣橱中永久删除。', action: '删除图片' }
      : confirmation ? { title: '撤回穿着记录？', description: `将撤回 ${date(confirmation.log.worn_date)} 的一次穿着，穿着次数也会相应减少。`, action: '撤回记录' }
      : undefined
  const logs = data?.wear_logs ?? []
  const visiblePages = Math.max(1, Math.ceil((data?.wear_total ?? 0) / 12))
  const currentPage = data?.wear_page ?? 1
  const costs = data ? [
    ['购入金额', money(data.purchase_price_unknown ? null : data.purchase_price, currency)], ['净投入', money(data.purchase_price_unknown ? null : data.net_cost, currency)],
    ['持有天数', data.holding_days > 0 ? number(data.holding_days) + ' 天' : '—'], ['日均成本', money(data.purchase_price_unknown || !data.purchase_date ? null : data.daily_cost, currency)],
    ['购入日期', date(data.purchase_date)], ['最近穿着', date(data.last_worn_at)],
    ...(data.status === 'sold' ? [['售出日期', date(data.sold_date)], ['售出金额', money(data.sold_price, currency)]] : []),
  ] : []

  return (
    <>
      <Dialog title={data?.name ?? '衣物详情'} onClose={onClose} size="large" busy={busy} footer={data && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" className="px-2.5 text-danger hover:bg-danger-bg hover:text-danger" disabled={disabled}
            onClick={() => setConfirmation({ type: 'garment' })}>删除衣物</Button>
          <div className="flex items-center gap-2">
            {data.image_url && data.cutout_available && (
              <Button variant="secondary" disabled={disabled} onClick={() => setCutout(data)}>
                <ScanLine size={15} aria-hidden="true" />涂抹抠图
              </Button>
            )}
            <Button variant="secondary" disabled={disabled} onClick={() => onEdit(data, discard)}>
              <Pencil size={15} aria-hidden="true" />编辑衣物
            </Button>
          </div>
        </div>
      )}>
        {error && <ErrorState message={error} retry={reload} />}
        {!data && !error && <LoadingState />}
        {data && <>
          <div className="px-4 pt-4 pb-3 sm:px-6 sm:pt-5 sm:pb-4">
            <div className="flex items-center gap-4 sm:gap-6">
              <div className="relative aspect-[4/5] w-24 shrink-0 overflow-hidden rounded-xl bg-rail ring-1 ring-inset ring-line/80 sm:aspect-[3/4] sm:w-36">
                <GarmentImage garment={data} category={category} variant="contain" priority="high" className="size-full" />
                {data.image_url && <button type="button" aria-label="查看原图" disabled={busy} onClick={() => setZoom(true)}
                  className="group absolute inset-0 rounded-[inherit]">
                  <span className="absolute right-1.5 bottom-1.5 grid size-7 place-items-center rounded-full bg-panel/90 text-ink shadow-panel ring-1 ring-line/80 backdrop-blur-xs transition-colors group-hover:text-accent sm:right-2 sm:bottom-2 sm:size-8">
                    <ZoomIn size={14} aria-hidden="true" />
                  </span>
                </button>}
              </div>
              <div className="flex min-w-0 flex-1 flex-col justify-center gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusBadge status={data.status} />{category && <Badge className="wrap-anywhere">{category.name}</Badge>}<SeasonBadges seasons={data.seasons} />
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                  <div className="min-w-0">
                    {/* F7: the product's core concept deserves its formula, once, where the number lives. */}
                    <p className="text-xs leading-5 text-dim" title="单次成本 = 净投入 ÷ 累计穿着次数">单次成本<span className="sr-only">（净投入 ÷ 累计穿着次数）</span></p>
                    <p className="text-xl leading-tight font-bold tracking-[-0.02em] text-ink tabular-nums sm:text-2xl">{money(data.cpw, currency)}</p>
                  </div>
                  <div aria-hidden="true" className="h-8 w-px bg-line" />
                  <div className="min-w-0">
                    <p className="text-xs leading-5 text-dim">累计穿着</p>
                    <p className="text-xl leading-tight font-bold tracking-[-0.02em] text-ink tabular-nums sm:text-2xl">{number(data.wear_count)} <span className="text-sm font-medium text-dim">次</span></p>
                  </div>
                </div>
                <p className="text-xs leading-5 wrap-anywhere text-dim">
                  购入 <span className="font-medium text-ink">{money(data.purchase_price_unknown ? null : data.purchase_price, currency)}</span>
                  <span aria-hidden="true" className="mx-1.5">·</span>持有 <span className="font-medium text-ink">{data.holding_days > 0 ? number(data.holding_days) + ' 天' : '—'}</span>
                  <span aria-hidden="true" className="mx-1.5 hidden sm:inline">·</span><span className="hidden sm:inline">日均 <span className="font-medium text-ink">{money(data.purchase_price_unknown || !data.purchase_date ? null : data.daily_cost, currency)}</span></span>
                </p>
              </div>
            </div>
          </div>

          <Tabs
            value={activeTab}
            onValueChange={(next) => {
              const value = next as 'wear' | 'info'
              if (value === activeTab) return
              setTabSlide(value === 'info' ? 'right' : 'left')
              setActiveTab(value)
            }}
            className="overflow-x-hidden"
          >
            <TabList ref={tabListRef} aria-label="衣物详情" className="relative flex gap-6 border-b border-line px-4 sm:px-6">
              <Tab value="wear" data-tab="wear" className={tabClass}>穿着打卡</Tab>
              <Tab value="info" data-tab="info" className={tabClass}>衣物档案</Tab>
              {indicator.ready && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 h-0.5 bg-ink motion-safe:transition-[left,width] motion-safe:duration-250 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)]"
                  style={{ left: indicator.left, width: indicator.width }}
                />
              )}
            </TabList>
            {actionError && <p role="alert" className="mx-4 mt-4 rounded-xl bg-danger-bg p-3 text-sm text-danger sm:mx-6">{actionError}</p>}
            <TabPanel value="wear" className={cn('space-y-5 px-4 py-4 sm:px-6 sm:py-5', tabSlide === 'left' && 'tab-slide-left')}>
              <form className="grid gap-3 rounded-2xl bg-rail/75 p-3.5 sm:grid-cols-[10.5rem_minmax(0,1fr)_auto] sm:items-end sm:p-4"
                onSubmit={(event) => void recordWear(event)}>
                <div className="min-w-0">
                  <label htmlFor={formId + '-date'} className="form-label">穿着日期</label>
                  <DatePicker id={formId + '-date'} name="worn_date" label="穿着日期" value={wearDate} disabled={disabled}
                    onChange={(next) => { setWearDate(next); draft.update({ dirty: Boolean(file || next !== defaultToday || note) }) }} />
                </div>
                <div className="min-w-0">
                  <label htmlFor={formId + '-note'} className="form-label">备注</label>
                  <Input id={formId + '-note'} name="note" value={note} disabled={disabled} placeholder="日常通勤、户外徒步（选填）"
                    onChange={(event) => { setNote(event.target.value); draft.update({ dirty: Boolean(file || wearDate !== defaultToday || event.target.value) }) }} />
                </div>
                <Button type="submit" variant="primary" disabled={disabled} busy={action === 'wear'} className="w-full sm:w-auto">
                  {action !== 'wear' && <Plus size={16} aria-hidden="true" />}{action === 'wear' ? '记录中…' : '记录穿着'}
                </Button>
              </form>
              <section aria-labelledby={formId + '-timeline'}>
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
                  <h3 id={formId + '-timeline'} className={sectionTitle}>穿着记录</h3>
                  <p className="text-xs text-dim">共 {number(data.wear_total)} 条记录</p>
                </div>
                {logs.length === 0 ? <p className="border-t border-line py-4 text-sm text-dim">还没有穿着记录。</p> :
                  <ol className="divide-y divide-line border-t border-line">
                    {logs.map((log) => <li key={log.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span aria-hidden="true" className="mt-[7px] size-1.5 shrink-0 rounded-full bg-accent" />
                        <div className="min-w-0">
                          <time dateTime={log.worn_date} className="block text-sm leading-5 font-semibold text-ink">{date(log.worn_date)}</time>
                          {log.note && <p className="mt-0.5 text-sm leading-5 whitespace-pre-wrap text-dim wrap-anywhere">{log.note}</p>}
                        </div>
                      </div>
                      <Button size="small" variant="ghost" className="shrink-0 font-medium" disabled={disabled}
                        aria-label={`撤回 ${date(log.worn_date)} 的穿着记录`} onClick={() => setConfirmation({ type: 'wear', log })}>撤回</Button>
                    </li>)}
                  </ol>}
                {visiblePages > 1 && <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  <Button size="small" disabled={loading || currentPage <= 1} onClick={() => setPage(currentPage - 1)}>上一页</Button>
                  <p className="text-xs text-dim">第 {number(currentPage)} 页，共 {number(visiblePages)} 页</p>
                  <Button size="small" disabled={loading || currentPage >= visiblePages} onClick={() => setPage(currentPage + 1)}>下一页</Button>
                </div>}
              </section>
            </TabPanel>
            <TabPanel value="info" className={cn('space-y-5 px-4 py-4 sm:px-6 sm:py-5', tabSlide === 'right' && 'tab-slide-right')}>
              <section className="space-y-2.5">
                <h3 className={sectionTitle}>资产与持有</h3>
                <Metrics values={costs} className="grid grid-cols-2 gap-x-4 gap-y-3.5 sm:grid-cols-3"
                  valueClassName="text-sm leading-5" />
              </section>
              <section className="space-y-2.5 border-t border-line pt-4">
                <h3 className={sectionTitle}>规格与收纳</h3>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5">
                  {fields.map(([key, label]) => {
                    const value = data[key].trim() || (key === 'color' ? data.color_hex : '')
                    return <div key={key} className="min-w-0">
                      <dt className="text-xs leading-5 text-dim">{label}</dt>
                      <dd className={cn('text-sm leading-5 font-medium whitespace-pre-wrap wrap-anywhere', !value && 'font-normal text-dim/70')}>
                        {key === 'color' && HEX_COLOR.test(data.color_hex) && <span className="mr-1.5 inline-block size-3 rounded-full border border-control/70 align-middle"
                          style={{ backgroundColor: data.color_hex }} aria-hidden="true" />}
                        {value || '—'}
                      </dd>
                    </div>
                  })}
                </dl>
              </section>
              <section className="space-y-2.5 border-t border-line pt-4">
                <h3 className={sectionTitle}>护理与备注</h3>
                {notes.some(([key]) => data[key].trim()) ?
                  <dl className="grid gap-2.5 sm:grid-cols-2">
                    {notes.filter(([key]) => data[key].trim()).map(([key, label]) => (
                      <div key={key} className="min-w-0 rounded-xl bg-rail/75 px-3.5 py-2.5 sm:only:col-span-2">
                        <dt className="text-xs leading-5 font-medium text-dim">{label}</dt>
                        <dd className="mt-0.5 text-sm leading-6 whitespace-pre-wrap wrap-anywhere text-ink">{data[key]}</dd>
                      </div>
                    ))}
                  </dl> : <p className="text-sm text-dim/80">暂无护理说明与备注。</p>}
              </section>
              <section className="space-y-2.5 border-t border-line pt-4">
                <h3 className={sectionTitle}>照片管理</h3>
                <ImagePicker file={file} onChange={changeFile} disabled={disabled}
                  existingPreview={data.image_url && <GarmentImage garment={data} category={category} variant="contain" decorative className="size-full" />}
                  aside={(file || data.image_url) ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {file && <Button variant="primary" size="small" onClick={() => void upload()} busy={action === 'image'} disabled={disabled}>
                        {action !== 'image' && <Upload size={15} aria-hidden="true" />}{action === 'image' ? '上传中…' : '上传图片'}
                      </Button>}
                      {data.image_url && <Button variant="ghost" size="small" className="text-danger hover:bg-danger-bg hover:text-danger" disabled={disabled}
                        onClick={() => setConfirmation({ type: 'image' })}>删除图片</Button>}
                    </div>
                  ) : undefined} />
              </section>
            </TabPanel>
          </Tabs>
        </>}
      </Dialog>
      {cutout && <GarmentCutoutDialog garment={cutout}
        onDirtyChange={(dirty) => draft.update({ dirty: Boolean(dirty || file || wearDate !== defaultToday || note) })}
        onSaving={(saving) => setBusy(saving ? 'cutout' : '')}
        onClose={() => { setCutout(undefined); reload() }}
        onSaved={() => { setCutout(undefined); updated('抠图已保存') }} />}
      {zoom && data && <Dialog title="查看原图" size="large" onClose={() => setZoom(false)}>
        <GarmentImage garment={data} category={category} variant="contain" priority="high" showOriginal className="h-[min(70dvh,48rem)]" />
      </Dialog>}
      {confirmation && confirmCopy && <ConfirmDialog {...confirmCopy} onClose={() => setConfirmation(undefined)} onConfirm={async () => {
        setBusy('delete')
        try {
          if (confirmation.type === 'garment') {
            await api<void>(path, { method: 'DELETE' })
            toast('衣物已删除')
            onDeleted()
          } else if (confirmation.type === 'image') {
            await api(path + '/image', { method: 'DELETE' })
            updated('图片已删除')
          } else {
            await api(path + '/wear/' + confirmation.log.id, { method: 'DELETE' })
            updated('已撤回穿着记录')
          }
        } finally {
          setBusy('')
        }
      }} />}
    </>
  )
}

export default GarmentDetailDialog
