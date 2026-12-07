import { useId, useState, type FormEvent } from 'react'
import { api, ApiError, errorMessage, json } from '@/api/client'
import { saveGarment } from '@/api/garments'
import { Button } from '@/components/ui/Button'
import { DatePicker } from '@/components/ui/DatePicker'
import { Dialog } from '@/components/ui/Dialog'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { statusGroups, statusLabels } from '@/lib/catalog'
import { date, money, number } from '@/lib/format'
import type { DraftState } from '@/lib/useUnsavedChanges'
import { toast } from '@/stores/useToastStore'
import type { BatchStatusInput, BatchStatusResponse, Garment, GarmentStatus } from '@/types/api'

export function BatchStatusDialog({ selected, currency, draft, onClose, onSaved, onConflict, onRestored }: {
  selected: Garment[]; currency: string; draft: DraftState; onClose: () => void; onSaved: () => void; onConflict: () => void; onRestored: () => void
}) {
  const id = useId()
  const [status, setStatus] = useState<GarmentStatus | ''>('')
  const [soldDate, setSoldDate] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [conflict, setConflict] = useState(false)
  const { busy } = draft
  const [error, setError] = useState('')

  const sold = selected.filter((item) => item.status === 'sold')
  const warnSale = Boolean(status && status !== 'sold' && sold.length)
  const canSubmit = Boolean(status && !busy && !conflict && (!warnSale || confirmed))

  async function undo() {
    let restored = 0
    for (const item of selected) {
      try {
        // A single versioned edit restores nullable sale fields as well as the original
        // status. The batch increments the version once, so subsequent edits are protected.
        if (item.status === 'sold' && !item.sold_date) continue
        await saveGarment({
          version: item.version + 1,
          name: item.name, category_id: item.category_id, seasons: item.seasons,
          purchase_date: item.purchase_date, purchase_price: item.purchase_price,
          purchase_price_unknown: item.purchase_price_unknown,
          status: item.status, sold_date: item.sold_date, sold_price: item.sold_price,
          brand: item.brand, size: item.size, color: item.color, color_hex: item.color_hex,
          material: item.material, storage_location: item.storage_location,
          purchase_channel: item.purchase_channel, care_notes: item.care_notes, notes: item.notes,
        }, item.id)
        restored++
      } catch {
        // Other items may still be restored when a record was deleted, edited, or could not be saved.
      }
    }
    onRestored()
    if (restored === selected.length) {
      toast('已撤销批量更改')
    } else {
      toast(`已恢复 ${number(restored)} 件，另有 ${number(selected.length - restored)} 件未能恢复。请核对衣物的最新状态。`, 'error')
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!status || !canSubmit || draft.current.current.busy) return
    const values = new FormData(event.currentTarget)
    const soldDate = String(values.get('sold_date') ?? '')
    const soldPrice = String(values.get('sold_price') ?? '')
    const body: BatchStatusInput = {
      ids: selected.map((item) => item.id), status,
      expected_sales: sold.map(({ id, sold_date, sold_price }) => ({ id, sold_date, sold_price })),
      sold_date: soldDate || null,
      sold_price: soldPrice ? Number(soldPrice) : null,
    }
    draft.update({ busy: true })
    setError('')
    try {
      const { updated } = await api<BatchStatusResponse>('/garments/batch-status', json('PATCH', body))
      toast(`已更新 ${number(updated)} 件衣物的状态`, {
        action: { label: '撤销', onClick: () => void undo() },
      })
      onSaved()
    } catch (error) {
      if (error instanceof ApiError && (error.status === 404 || error.status === 409)) {
        setConflict(true)
        draft.update({ dirty: false })
        onConflict()
        setError(error.status === 404 ? '部分衣物已不存在。请关闭窗口后重新选择。'
          : '所选衣物的售出信息已变化。请关闭窗口并重新选择，核对最新信息。')
      } else {
        setError(errorMessage(error))
      }
    } finally {
      draft.update({ busy: false })
    }
  }

  return (
    <Dialog title="批量更改状态" description={`将更改所选 ${number(selected.length)} 件衣物的状态。`} size="small" busy={busy} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)} onChange={() => draft.update({ dirty: true })} className="space-y-4 p-4 sm:p-6">
        <div>
          <label htmlFor={id + '-status'} className="form-label">新状态</label>
          <Select id={id + '-status'} label="新状态" value={status} disabled={busy || conflict} placeholder="请选择目标状态"
            onChange={(value) => { setStatus(value as GarmentStatus); setConfirmed(false); draft.update({ dirty: true }) }}
            options={statusGroups.map(({ group, hint, statuses }) => ({ group: hint ? `${group}（${hint}）` : group, options: statuses.map((value) => ({ value, label: statusLabels[value] })) }))} />
        </div>
        {warnSale && <div className="space-y-3 rounded-lg border border-caution/30 bg-caution-bg p-3 text-sm text-caution">
          <p className="font-semibold">以下衣物的售出日期和售出金额将被清除</p>
          <ul className="max-h-48 space-y-2 overflow-auto wrap-anywhere" aria-label="将清除的售出信息">
            {sold.map((item) => <li key={item.id}>
              <p className="font-semibold">{item.name}</p>
              <p className="text-xs">日期 {date(item.sold_date)}　金额 {money(item.sold_price, currency)}</p>
            </li>)}
          </ul>
          <label className="flex min-h-11 items-center gap-2 border-t border-caution/30 pt-2 font-medium">
            <input type="checkbox" className="size-4 shrink-0 accent-caution" checked={confirmed} disabled={busy || conflict}
              onChange={(event) => setConfirmed(event.target.checked)} />
            确认清除以上售出信息
          </label>
        </div>}
        {status === 'sold' && <fieldset disabled={busy} className="space-y-3">
          <div>
            <label htmlFor={id + '-sale-date'} className="form-label">售出日期</label>
            <DatePicker id={id + '-sale-date'} name="sold_date" label="售出日期" placeholder="选择日期（选填）" clearable
              value={soldDate} onChange={(value) => { setSoldDate(value); draft.update({ dirty: true }) }} disabled={busy} />
            <p className="mt-1 text-xs text-dim">留空时保留已有日期，新售出的衣物使用今天。</p>
          </div>
          <div>
            <label htmlFor={id + '-sale-price'} className="form-label">每件售出金额</label>
            <Input id={id + '-sale-price'} name="sold_price" type="number" min="0" step="any" />
            <p className="mt-1 text-xs text-dim">留空时保留已有金额。</p>
          </div>
        </fieldset>}
        {error && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button disabled={busy} onClick={onClose}>取消</Button>
          <Button type="submit" variant={warnSale ? 'danger' : 'primary'} busy={busy} disabled={!canSubmit}>{busy ? '更新中…' : '更新状态'}</Button>
        </div>
      </form>
    </Dialog>
  )
}

export default BatchStatusDialog
