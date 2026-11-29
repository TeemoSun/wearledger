import { useEffect, useId, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { Camera, ImagePlus, Images, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'

const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const acceptTypes = allowed.join(',')

export function ImagePicker({ file, onChange, disabled, existingPreview, previewSize = 'small' }: {
  file: File | null; onChange: (file: File | null) => void; disabled?: boolean; existingPreview?: ReactNode; previewSize?: 'small' | 'large'
}) {
  const galleryInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const errorId = useId()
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
    <div onDragOver={(event) => { event.preventDefault(); if (!disabled) setDragging(true) }}
      onDragLeave={(event) => { if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDragging(false) }} onDrop={drop}
      className={cn('rounded-2xl bg-rail/80 p-3 ring-1 ring-inset ring-transparent transition-colors',
        !disabled && dragging && 'bg-mark ring-accent/60')}>
      <input ref={galleryInput} hidden name="file" type="file" accept={acceptTypes} disabled={disabled} aria-label="从相册选择图片"
        onChange={(event) => { select(event.currentTarget.files); event.currentTarget.value = '' }} />
      <input ref={cameraInput} hidden type="file" accept={acceptTypes} capture="environment" disabled={disabled} aria-label="拍照上传图片"
        onChange={(event) => { select(event.currentTarget.files); event.currentTarget.value = '' }} />
      <div className="flex items-center gap-3">
        <button type="button" disabled={disabled} onClick={() => galleryInput.current?.click()}
          aria-label={file || existingPreview ? '重新从相册选择图片' : '选择衣物图片'}
          className={cn('grid aspect-[4/5] shrink-0 place-items-center overflow-hidden rounded-xl bg-panel shadow-panel ring-1 ring-inset ring-line/80 transition-opacity hover:opacity-90 disabled:opacity-55',
            previewSize === 'large' ? 'w-16 sm:w-20' : 'w-14')}>
          {url ? <img src={url} alt="待上传图片预览" className="size-full object-cover" />
            : existingPreview || <ImagePlus size={20} strokeWidth={1.6} aria-hidden="true" className="text-dim" />}
        </button>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <Button variant="secondary" size="small" disabled={disabled} onClick={() => galleryInput.current?.click()}
            aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}>
            <Images size={15} aria-hidden="true" />相册
          </Button>
          <Button variant="secondary" size="small" disabled={disabled} onClick={() => cameraInput.current?.click()}
            aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}>
            <Camera size={15} aria-hidden="true" />拍照
          </Button>
          {file && <Button variant="ghost" size="icon" className="ml-auto" aria-label="移除待上传图片" disabled={disabled}
            onClick={() => { setError(''); onChange(null) }}><X size={17} aria-hidden="true" /></Button>}
        </div>
      </div>
      {error && <p id={errorId} className="mt-2 text-sm text-danger" role="alert">{error}</p>}
    </div>
  )
}
