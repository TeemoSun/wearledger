import { useState } from 'react'
import { errorMessage } from '@/api/client'
import { Button } from './Button'
import { Dialog } from './Dialog'

interface ConfirmDialogProps {
  title: string
  description: string
  action: string
  cancel?: string
  onClose: () => void
  onConfirm: () => void | Promise<void>
  errorText?: (error: unknown) => string
}

export function ConfirmDialog({ title, description, action, cancel = '取消', onClose, onConfirm, errorText = errorMessage }: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function confirm() {
    setBusy(true)
    setError('')
    try {
      await onConfirm()
      onClose()
    } catch (error) {
      setError(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title={title} description={description} size="small" busy={busy} role="alertdialog" priority onClose={onClose}>
      <div className="space-y-4 p-4 sm:p-6">
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button disabled={busy} onClick={onClose}>{cancel}</Button>
          <Button busy={busy} variant="danger" onClick={() => void confirm()}>{busy ? '处理中…' : action}</Button>
        </div>
      </div>
    </Dialog>
  )
}
