import { useEffect, useId, useRef, useState, type DragEvent } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'

const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

export function ImagePicker({ file, onChange, disabled, label = '选择衣物图片', previewSize = 'small', className }: {
  file: File | null; onChange: (file: File | null) => void; disabled?: boolean; label?: string; previewSize?: 'small' | 'large'; className?: string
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
  return (
    <div onDragOver={(event) => { event.preventDefault(); if (!disabled) setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={drop}
      className={cn('rounded-lg border border-dashed border-control bg-canvas p-3', dragging && 'border-accent bg-mark', className)}>
      <input ref={input} hidden name="file" type="file" accept={allowed.join(',')} disabled={disabled} aria-label={label} onChange={(event) => {
        select(event.currentTarget.files)
        event.currentTarget.value = ''
      }} />
      <div className="flex flex-wrap items-center gap-3">
        {url && <img src={url} width={56} height={68} alt="待上传图片预览" className={cn('rounded-md object-contain', previewSize === 'large' ? 'h-36 w-full bg-rail md:h-48' : 'h-[68px] w-14')} />}
        <div className="min-w-0 flex-1">
          <Button size="small" disabled={disabled} onClick={() => input.current?.click()} aria-invalid={Boolean(error)} aria-describedby={error ? hint + ' ' + errorId : hint}>
            <ImagePlus size={16} aria-hidden="true" />{file ? '重新选择' : label}
          </Button>
          <p id={hint} className="mt-2 text-xs leading-5 text-dim wrap-anywhere">{file?.name ?? '可拖放一张 JPEG、PNG、WebP 或 GIF，最大 10 MB。'}</p>
        </div>
        {file && <Button variant="ghost" size="icon" aria-label="移除待上传图片" disabled={disabled} onClick={() => { setError(''); onChange(null) }}><X size={17} aria-hidden="true" /></Button>}
      </div>
      {error && <p id={errorId} className="mt-2 text-sm text-danger" role="alert">{error}</p>}
    </div>
  )
}
