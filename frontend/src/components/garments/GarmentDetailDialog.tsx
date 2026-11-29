import { CalendarPlus, Pencil, Trash2, Undo2, Upload, ZoomIn } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { api, errorMessage } from '@/api/client'
import { addWear, uploadGarmentImage } from '@/api/garments'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Dialog } from '@/components/ui/Dialog'
import { ErrorState, LoadingState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { Tab, TabList, TabPanel, Tabs } from '@/components/ui/Tabs'
import { date, HEX_COLOR, money, number } from '@/lib/format'
import { useApiData } from '@/lib/useApiData'
import type { DraftState } from '@/lib/useUnsavedChanges'
import { usePrefsStore } from '@/stores/usePrefsStore'
import { toast } from '@/stores/useToastStore'
import type { Category, GarmentDetail, WearLog } from '@/types/api'
import { GarmentImage } from './GarmentImage'
import { SeasonBadges, StatusBadge } from './GarmentBadges'
import { ImagePicker } from './ImagePicker'

const fields = [
  ['brand', '品牌'], ['size', '尺码'], ['color', '颜色'], ['material', '材质'],
  ['storage_location', '存放位置'], ['purchase_channel', '购入渠道'], ['care_notes', '护理说明'], ['notes', '备注'],
] as const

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

function Metrics({ values, className }: { values: string[][]; className: string }) {
  return <dl className={className}>
    {values.map(([label, value]) => <div key={label} className="min-w-0">
      <dt className="text-xs leading-5 text-dim">{label}</dt><dd className="font-semibold wrap-anywhere">{value}</dd>
    </div>)}
  </dl>
}

export function GarmentDetailDialog({ id, revision, categories, draft, onClose, onEdit, onChanged, onDeleted }: DetailProps) {
  const path = `/garments/${id}`
  const [action, setAction] = useState('')
  const [zoom, setZoom] = useState(false)
  const busy = draft.busy
  const [actionError, setActionError] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [wearDate, setWearDate] = useState('')
  const [note, setNote] = useState('')
  const [page, setPage] = useState(1)
  const { data, error, loading, reload } = useApiData<GarmentDetail>(path + '?wear_page=' + page, revision, 'previous-query')
  const [confirmation, setConfirmation] = useState<Confirmation>()
  const formId = useId()
  const currency = usePrefsStore((state) => state.preferences?.currency_symbol ?? '¥')
  const category = categories.find((item) => item.id === data?.category_id)
  const disabled = busy || loading

  function setBusy(next: string) {
    setAction(next)
    draft.update({ busy: Boolean(next) })
  }

  function changeFile(next: File | null) {
    setFile(next)
    draft.update({ dirty: Boolean(next || wearDate || note) })
  }

  function discard() {
    setFile(null)
    setWearDate('')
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
      setWearDate('')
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
    ['购入金额', money(data.purchase_price, currency)], ['净投入', money(data.net_cost, currency)],
    ['持有天数', number(data.holding_days) + ' 天'], ['日均持有成本', money(data.daily_cost, currency)],
    ['购入日期', date(data.purchase_date)], ['最近穿着', date(data.last_worn_at)],
    ...(data.status === 'sold' ? [['售出日期', date(data.sold_date)], ['售出金额', money(data.sold_price, currency)]] : []),
  ] : []

  return (
    <>
      <Dialog title={data?.name ?? '衣物详情'} onClose={onClose} size="large" busy={busy}>
        {error && <ErrorState message={error} retry={reload} />}
        {!data && !error && <LoadingState />}
        {data && <>
          <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-start gap-3 px-4 py-4 sm:grid-cols-[minmax(0,0.75fr)_minmax(0,1fr)] sm:gap-5 sm:px-6 sm:py-5">
            <div className="min-w-0">
              {data.image_url ? <button type="button" aria-label="查看原图" onClick={() => setZoom(true)}
                className="group relative block w-full rounded-lg hover:ring-1 hover:ring-accent">
                <GarmentImage garment={data} category={category} variant="contain" priority="high" className="h-24 rounded-lg border border-line sm:h-64" />
                <span className="absolute right-1 bottom-1 flex items-center gap-0.5 rounded-md bg-panel px-1 py-1 text-xs font-medium whitespace-nowrap text-accent shadow-panel sm:right-2 sm:bottom-2 sm:gap-1 sm:px-2">
                  <ZoomIn size={16} aria-hidden="true" /><span>查看原图</span>
                </span>
              </button> : <GarmentImage garment={data} category={category} variant="contain" className="h-24 rounded-lg border border-line sm:h-64" />}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusBadge status={data.status} />{category && <Badge className="wrap-anywhere">{category.name}</Badge>}<SeasonBadges seasons={data.seasons} />
              </div>
              <Metrics values={[
                ['穿着次数', number(data.wear_count) + ' 次'], ['单次穿着成本', money(data.cpw, currency)],
              ]} className="mt-2.5 grid grid-cols-2 gap-2 sm:mt-4" />
              <Metrics values={costs} className="mt-3 hidden grid-cols-2 gap-x-4 gap-y-2 border-t border-line pt-3 sm:grid" />
              <Button variant="ghost" size="small" className="mt-1.5 px-1.5 text-accent sm:mt-3" disabled={disabled} onClick={() => onEdit(data, discard)}>
                <Pencil size={15} aria-hidden="true" />编辑衣物
              </Button>
            </div>
          </div>

          <Tabs defaultValue="wear">
            <TabList aria-label="衣物详情" className="flex gap-1 border-y border-line px-4 py-1.5 sm:px-6">
              <Tab value="wear" className="choice">记录穿着</Tab>
              <Tab value="info" className="choice">衣物资料</Tab>
            </TabList>
            {actionError && <p role="alert" className="mx-4 mt-4 rounded-lg bg-danger-bg p-3 text-sm text-danger sm:mx-6">{actionError}</p>}
            <TabPanel value="wear" className="space-y-5 px-4 py-5 sm:px-6">
              <form className="grid gap-3 sm:grid-cols-[1fr_1.25fr_auto] sm:items-end" onSubmit={(event) => void recordWear(event)}>
                <div className="min-w-0">
                  <label htmlFor={formId + '-date'} className="form-label">穿着日期 <span className="text-xs font-normal text-dim">（留空为今天）</span></label>
                  <Input id={formId + '-date'} name="worn_date" type="date" min="0001-01-01" max="9999-12-31" value={wearDate} disabled={disabled} onChange={(event) => { setWearDate(event.target.value); draft.update({ dirty: Boolean(file || event.target.value || note) }) }} />
                </div>
                <div className="min-w-0">
                  <label htmlFor={formId + '-note'} className="form-label">穿着备注 <span className="text-xs font-normal text-dim">（选填）</span></label>
                  <Input id={formId + '-note'} name="note" value={note} disabled={disabled} onChange={(event) => { setNote(event.target.value); draft.update({ dirty: Boolean(file || wearDate || event.target.value) }) }} />
                </div>
                <Button type="submit" variant="primary" disabled={disabled} busy={action === 'wear'} className="justify-self-start">
                  {action !== 'wear' && <CalendarPlus size={16} aria-hidden="true" />}{action === 'wear' ? '记录中…' : '记录穿着'}
                </Button>
              </form>
              <section aria-labelledby={formId + '-timeline'}>
                <h3 id={formId + '-timeline'} className="mb-2 font-semibold">穿着记录</h3>
                {logs.length === 0 ? <p className="py-3 text-sm text-dim">还没有穿着记录。</p> : <ol className="border-l border-line pl-4">
                  {logs.map((log) => <li key={log.id} className="data-row relative flex items-start justify-between gap-2 py-2.5 before:absolute before:top-5 before:-left-5 before:size-[7px] before:rounded-full before:bg-accent">
                    <div className="min-w-0">
                      <time dateTime={log.worn_date} className="text-sm font-semibold">{date(log.worn_date)}</time>
                      {log.note && <p className="mt-1 text-sm leading-5 whitespace-pre-wrap text-dim wrap-anywhere">{log.note}</p>}
                    </div>
                    <Button size="small" variant="ghost" disabled={disabled} aria-label={`撤回 ${date(log.worn_date)} 的穿着记录`} onClick={() => setConfirmation({ type: 'wear', log })}>
                      <Undo2 size={15} aria-hidden="true" />撤回
                    </Button>
                  </li>)}
                </ol>}
                {visiblePages > 1 && <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button size="small" disabled={loading || currentPage <= 1} onClick={() => setPage(currentPage - 1)}>上一页</Button>
                  <p className="text-xs text-dim">第 {number(currentPage)} 页，共 {number(visiblePages)} 页</p>
                  <Button size="small" disabled={loading || currentPage >= visiblePages} onClick={() => setPage(currentPage + 1)}>下一页</Button>
                </div>}
              </section>
            </TabPanel>
            <TabPanel value="info" className="space-y-5 px-4 py-5 sm:px-6">
              <h3 className="text-base font-semibold wrap-anywhere">{data.name}</h3>
              <Metrics values={costs} className="grid grid-cols-2 gap-3 border-y border-line py-3 sm:hidden" />
              <dl className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
                {fields.map(([key, label]) => <div key={key} className="min-w-0">
                  <dt className="mb-1 text-xs font-medium text-dim">{label}</dt>
                  <dd className="text-base leading-6 whitespace-pre-wrap wrap-anywhere sm:text-sm">
                    {key === 'color' && HEX_COLOR.test(data.color_hex) && <span className="mr-1.5 inline-block size-3 rounded-full border border-control align-middle" style={{ backgroundColor: data.color_hex }} aria-hidden="true" />}
                    {data[key] || (key === 'color' ? data.color_hex : '') || '—'}
                  </dd>
                </div>)}
              </dl>
              <section className="space-y-2 border-t border-line pt-4">
                <h3 className="text-sm font-semibold">管理图片</h3>
                <ImagePicker file={file} onChange={changeFile} disabled={disabled} label={data.image_url ? '选择替换图片' : '选择衣物图片'} />
                <div className="flex flex-wrap gap-2">
                  {file && <Button variant="primary" onClick={() => void upload()} busy={action === 'image'} disabled={disabled}>
                    {action !== 'image' && <Upload size={15} aria-hidden="true" />}{action === 'image' ? '上传中…' : '上传图片'}
                  </Button>}
                  {data.image_url && <Button variant="danger" disabled={disabled} onClick={() => setConfirmation({ type: 'image' })}>删除图片</Button>}
                </div>
              </section>
            </TabPanel>
          </Tabs>
          <div className="flex justify-end border-t border-line px-4 py-3 sm:px-6">
            <Button variant="danger" size="small" disabled={disabled} onClick={() => setConfirmation({ type: 'garment' })}>
              <Trash2 size={15} aria-hidden="true" />删除衣物
            </Button>
          </div>
        </>}
      </Dialog>
      {zoom && data && <Dialog title="查看原图" size="large" onClose={() => setZoom(false)}>
        <GarmentImage garment={data} category={category} variant="contain" priority="high" className="h-[min(70dvh,48rem)]" />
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
