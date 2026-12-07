import { Pencil, Upload, ZoomIn } from 'lucide-react'
import { useState } from 'react'
import { api, errorMessage } from '@/api/client'
import { uploadGarmentImage } from '@/api/garments'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Dialog } from '@/components/ui/Dialog'
import { ErrorState, LoadingState } from '@/components/ui/EmptyState'
import { cn } from '@/lib/cn'
import { date, HEX_COLOR, money, number } from '@/lib/format'
import { useApiData } from '@/lib/useApiData'
import type { DraftState } from '@/lib/useUnsavedChanges'
import { usePrefsStore } from '@/stores/usePrefsStore'
import { toast } from '@/stores/useToastStore'
import type { Category, GarmentDetail } from '@/types/api'
import { GarmentImage } from './GarmentImage'
import { SeasonBadges, StatusBadge } from './GarmentBadges'
import { ImagePicker } from './ImagePicker'

const fields = [
  ['brand', '品牌'], ['size', '尺码'], ['color', '颜色'], ['material', '材质'],
  ['storage_location', '存放位置'], ['purchase_channel', '购入渠道'],
] as const

const notes = [['care_notes', '护理说明'], ['notes', '备注']] as const
const sectionTitle = 'text-xs font-semibold tracking-wide text-dim'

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

type Confirmation = { type: 'garment' } | { type: 'image' }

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
  const busy = draft.busy
  const [actionError, setActionError] = useState('')
  const [photoNotice, setPhotoNotice] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const { data, error, loading, reload } = useApiData<GarmentDetail>(path, revision, 'previous-query')
  const [confirmation, setConfirmation] = useState<Confirmation>()
  const currency = usePrefsStore((state) => state.preferences?.currency_symbol ?? '¥')
  const category = categories.find((item) => item.id === data?.category_id)
  const disabled = busy || loading

  function setBusy(next: string) {
    setAction(next)
    draft.update({ busy: Boolean(next) })
  }

  function changeFile(next: File | null) {
    setFile(next)
    setPhotoNotice('')
    draft.update({ dirty: next !== null })
  }

  function discard() {
    setFile(null)
    setActionError('')
  }

  function updated(message: string) {
    reload()
    onChanged()
    setPhotoNotice(message)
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
    ? { title: '删除衣物？', description: `“${data?.name}”的资料和图片都会永久删除。`, action: '删除衣物' }
    : confirmation
      ? { title: '删除图片？', description: '这张衣物图片将从衣橱中永久删除。', action: '删除图片' }
      : undefined
  const costs = data ? [
    ['购入金额', money(data.purchase_price_unknown ? null : data.purchase_price, currency)], ['净投入', money(data.purchase_price_unknown ? null : data.net_cost, currency)],
    ['持有天数', data.holding_days > 0 ? number(data.holding_days) + ' 天' : '—'], ['日均成本', money(data.purchase_price_unknown || !data.purchase_date ? null : data.daily_cost, currency)],
    ['购入日期', date(data.purchase_date)],
    ...(data.status === 'sold' ? [['售出日期', date(data.sold_date)], ['售出金额', money(data.sold_price, currency)]] : []),
  ] : []

  return (
    <>
      <Dialog title={data?.name ?? '衣物详情'} onClose={onClose} size="large" busy={busy} footer={data && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" className="px-2.5 text-danger hover:bg-danger-bg hover:text-danger" disabled={disabled}
            onClick={() => setConfirmation({ type: 'garment' })}>删除衣物</Button>
          <div className="flex items-center gap-2">
            <Button variant={file ? 'secondary' : 'primary'} disabled={disabled} onClick={() => onEdit(data, discard)}>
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
              <div className="relative aspect-[4/5] w-24 shrink-0 overflow-hidden rounded-xl bg-rail ring-1 ring-inset ring-line/80 sm:w-36">
                <GarmentImage garment={data} category={category} variant="contain" priority="high" className="size-full" />
                {data.image_url && <button type="button" aria-label="查看原图" disabled={busy} onClick={() => setZoom(true)}
                  className="group absolute inset-0 rounded-[inherit]">
                  <span className="absolute right-1.5 bottom-1.5 grid size-7 place-items-center rounded-full bg-panel text-ink shadow-panel ring-1 ring-line/80 transition-colors group-hover:text-accent sm:right-2 sm:bottom-2 sm:size-8">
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
                    <p className="text-xs leading-5 text-dim">购入金额</p>
                    <p className="text-xl leading-tight font-bold tracking-[-0.02em] wrap-anywhere text-ink tabular-nums sm:text-2xl">{money(data.purchase_price_unknown ? null : data.purchase_price, currency)}</p>
                  </div>
                  <div aria-hidden="true" className="h-8 w-px bg-line" />
                  <div className="min-w-0">
                    <p className="text-xs leading-5 text-dim">日均成本</p>
                    <p className="text-xl leading-tight font-bold tracking-[-0.02em] wrap-anywhere text-ink tabular-nums sm:text-2xl">{money(data.purchase_price_unknown || !data.purchase_date ? null : data.daily_cost, currency)}</p>
                  </div>
                </div>
                <p className="text-xs leading-5 wrap-anywhere text-dim">
                  持有 <span className="font-medium text-ink">{data.holding_days > 0 ? number(data.holding_days) + ' 天' : '—'}</span>
                  <span aria-hidden="true" className="mx-1.5">·</span>购入 <span className="font-medium text-ink">{date(data.purchase_date)}</span>
                </p>
              </div>
            </div>
          </div>

          {actionError && <p role="alert" className="mx-4 mt-4 rounded-xl bg-danger-bg p-3 text-sm text-danger sm:mx-6">{actionError}</p>}
          <div className="space-y-5 px-4 py-4 sm:px-6 sm:py-5">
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
                    <dd className={cn('text-sm leading-5 font-medium whitespace-pre-wrap wrap-anywhere', !value && 'font-normal text-dim')}>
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
                </dl> : <p className="text-sm text-dim">暂无护理说明与备注。</p>}
            </section>
            <section className="space-y-2.5 border-t border-line pt-4">
              <h3 className={sectionTitle}>照片管理</h3>
              {photoNotice && <p role="status" className="text-sm text-positive">{photoNotice}</p>}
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
          } else {
            await api(path + '/image', { method: 'DELETE' })
            updated('图片已删除')
          }
        } finally {
          setBusy('')
        }
      }} />}
    </>
  )
}

export default GarmentDetailDialog
