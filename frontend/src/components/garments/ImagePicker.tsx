import { useEffect, useId, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'

const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

export function ImagePicker({ file, onChange, disabled, existingPreview, previewSize = 'small' }: {
  file: File | null; onChange: (file: File | null) => void; disabled?: boolean; existingPreview?: ReactNode; previewSize?: 'small' | 'large'
}) {
  const input = useRef<HTMLInputElement>(null)
  const hint = useId()
  const errorId = hint + '-error'
  const [preview, setPreview] = useState<{ file: File; url: string }>()
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setPreview({ file, url })
    return () => URL.revokeObjectURL(url)
  }, [file])

  function select(files: FileList | null) {
    if (!files?.length || disabled) return
    const selected = files[0]
    if (files.length > 1) { setError('每次可上传一张图片'); return }
    if (!(allowed.includes(selected.type) || (!selected.type && /\.(jpe?g|png|webp|gif)$/i.test(selected.name)))) {
      setError('请选择 JPEG、PNG、WebP 或 GIF 图片')
      return
    }
    if (selected.size > 10 * 1024 * 1024) { setError('单张图片不能超过 10 MB'); return }
    setError('')
    onChange(selected)
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    select(event.dataTransfer.files)
  }

  const url = preview?.file === file ? preview?.url : undefined
  const label = file || existingPreview ? '更换照片' : '添加衣物照片'
  return (
    <div onDragOver={(event) => { event.preventDefault(); if (!disabled) setDragging(true) }}
      onDragLeave={(event) => { if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDragging(false) }} onDrop={drop}
      className={cn('rounded-2xl bg-rail/80 p-3 ring-1 ring-inset ring-transparent transition-colors',
        !disabled && (dragging ? 'bg-mark ring-accent/60' : 'hover:bg-rail'))}>
      <input ref={input} hidden name="file" type="file" accept={allowed.join(',')} disabled={disabled} aria-label={label} onChange={(event) => {
        select(event.currentTarget.files)
        event.currentTarget.value = ''
      }} />
      <div className="relative flex items-center gap-3.5">
        <div className={cn('grid aspect-[4/5] shrink-0 place-items-center overflow-hidden rounded-xl bg-panel shadow-panel ring-1 ring-inset ring-line/80', previewSize === 'large' ? 'w-16 sm:w-20' : 'w-14')}>
          {url ? <img src={url} alt="待上传图片预览" className="size-full object-contain" />
            : existingPreview || <ImagePlus size={20} strokeWidth={1.6} aria-hidden="true" className="text-dim" />}
        </div>
        <div className="min-w-0 flex-1">
          <button type="button" disabled={disabled} onClick={() => input.current?.click()} aria-invalid={Boolean(error)}
            aria-describedby={error ? hint + ' ' + errorId : hint}
            className="rounded text-left text-sm font-semibold text-ink transition-colors after:absolute after:inset-0 hover:text-accent disabled:opacity-55">{label}</button>
          <p id={hint} title={file?.name} className={cn('mt-0.5 text-xs leading-5 text-dim', file && 'truncate')}>
            {file?.name ?? 'JPG、PNG、WebP 或 GIF · 最大 10 MB'}
          </p>
        </div>
        {file && <Button variant="ghost" size="icon" className="relative z-10" aria-label="移除待上传图片" disabled={disabled}
          onClick={() => { setError(''); onChange(null) }}><X size={17} aria-hidden="true" /></Button>}
      </div>
      {error && <p id={errorId} className="mt-2 text-sm text-danger" role="alert">{error}</p>}
    </div>
  )
}
