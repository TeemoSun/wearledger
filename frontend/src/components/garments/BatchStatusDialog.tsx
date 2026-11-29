import { useId, useState, type FormEvent } from 'react'
import { api, ApiError, errorMessage, json } from '@/api/client'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { statuses, statusLabels } from '@/lib/catalog'
import { number } from '@/lib/format'
import { toast } from '@/stores/useToastStore'
import type { BatchStatusInput, BatchStatusResponse, GarmentStatus } from '@/types/api'

export function BatchStatusDialog({ selected, onClose, onSaved }: { selected: ReadonlySet<number>; onClose: () => void; onSaved: () => void }) {
  const id = useId()
  const [status, setStatus] = useState<GarmentStatus>('stored')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const soldDate = String(values.get('sold_date') ?? '')
    const soldPrice = String(values.get('sold_price') ?? '')
    const body: BatchStatusInput = {
      ids: [...selected], status, sold_date: soldDate || null, sold_price: soldPrice ? Number(soldPrice) : null,
    }
    setBusy(true)
    setError('')
    try {
      const { updated } = await api<BatchStatusResponse>('/garments/batch-status', json('PATCH', body))
      toast(`已更新 ${number(updated)} 件衣物的状态`)
      onSaved()
    } catch (error) {
      setError(error instanceof ApiError && error.status === 404
        ? '部分衣物已不存在。请取消批量选择，刷新衣橱后重新选择。' : errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title="批量更改状态" description={`将更改所选 ${number(selected.size)} 件衣物的状态。`} size="small" busy={busy} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)} className="space-y-4 p-4 sm:p-6">
        <div>
          <label htmlFor={id + '-status'} className="form-label">新状态</label>
          <Select id={id + '-status'} label="新状态" value={status} disabled={busy} onChange={(value) => setStatus(value as GarmentStatus)}
            options={statuses.map((value) => ({ value, label: statusLabels[value] }))} />
        </div>
        {status === 'sold' && <fieldset disabled={busy} className="space-y-3">
          <div>
            <label htmlFor={id + '-sale-date'} className="form-label">售出日期</label>
            <Input id={id + '-sale-date'} name="sold_date" type="date" min="0001-01-01" max="9999-12-31" />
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
          <Button type="submit" variant="primary" busy={busy}>{busy ? '更新中…' : '更新状态'}</Button>
        </div>
      </form>
    </Dialog>
  )
}
