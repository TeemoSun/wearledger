import * as Radix from '@radix-ui/react-dialog'
import { useEffect, useId, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from 'react'
import { Camera, ImagePlus, Images, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'

const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const acceptTypes = allowed.join(',')

export function ImagePicker({
  file,
  onChange,
  disabled,
  existingPreview,
  placeholderPreview,
  previewSize = 'small',
  aside,
  trigger,
  onError,
}: {
  file: File | null
  onChange: (file: File | null) => void
  disabled?: boolean
  existingPreview?: ReactNode
  placeholderPreview?: ReactNode
  previewSize?: 'small' | 'large'
  aside?: ReactNode
  trigger?: (open: (event: MouseEvent<HTMLButtonElement>) => void, expanded: boolean) => ReactNode
  onError?: (message: string) => void
}) {
  const galleryInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const focusTarget = useRef<HTMLElement | null>(null)
  const tileRef = useRef<HTMLButtonElement>(null)
  const errorId = useId()
  const [preview, setPreview] = useState<{ file: File; url: string }>()
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setPreview({ file, url })
    return () => URL.revokeObjectURL(url)
  }, [file])

  function openMenu(event: MouseEvent<HTMLButtonElement>) {
    focusTarget.current = event.currentTarget
    setMenuOpen(true)
  }

  function reportError(message: string) {
    if (onError) onError(message)
    else setError(message)
  }

  function select(files: FileList | null) {
    if (!files?.length || disabled) return
    const selected = files[0]
    if (files.length > 1) { reportError('每次可上传一张图片'); return }
    if (!(allowed.includes(selected.type) || (!selected.type && /\.(jpe?g|png|webp|gif)$/i.test(selected.name)))) {
      reportError('请选择 JPEG、PNG、WebP 或 GIF 图片')
      return
    }
    if (selected.size > 10 * 1024 * 1024) { reportError('单张图片不能超过 10 MB'); return }
    setError('')
    onChange(selected)
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    select(event.dataTransfer.files)
  }

  function openSource(target: 'gallery' | 'camera') {
    const el = target === 'camera' ? cameraInput.current : galleryInput.current
    setMenuOpen(false)
    el?.click()
  }

  const url = preview?.file === file ? preview?.url : undefined
  const hasVisual = Boolean(url || existingPreview)

  return (
    <div onDragOver={(event) => { event.preventDefault(); if (!disabled) setDragging(true) }}
      onDragLeave={(event) => { if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDragging(false) }}
      onDrop={drop}>
      <input ref={galleryInput} hidden name="file" type="file" accept={acceptTypes} disabled={disabled} aria-label="从相册选择图片"
        onChange={(event) => { select(event.currentTarget.files); event.currentTarget.value = '' }} />
      <input ref={cameraInput} hidden type="file" accept={acceptTypes} capture="environment" disabled={disabled} aria-label="拍照上传图片"
        onChange={(event) => { select(event.currentTarget.files); event.currentTarget.value = '' }} />

      {trigger ? trigger(openMenu, menuOpen) : <div className="flex items-center gap-3.5 sm:gap-4">
        <div className={cn('relative shrink-0 rounded-2xl transition-colors', !disabled && dragging && 'ring-2 ring-accent')}>
          <button ref={tileRef} type="button" disabled={disabled} onClick={openMenu}
            aria-haspopup="dialog" aria-expanded={menuOpen}
            aria-label={hasVisual ? '更换衣物照片' : '添加衣物照片'}
            aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}
            className={cn(
              'grid aspect-[4/5] place-items-center overflow-hidden rounded-2xl bg-rail text-dim ring-1 ring-inset ring-line transition-colors hover:bg-subtle hover:text-ink disabled:opacity-55',
              previewSize === 'large' ? 'w-20 sm:w-22' : 'w-16 sm:w-18',
              hasVisual && 'bg-panel',
            )}>
            {url ? <img src={url} alt="" width={80} height={100} className="size-full object-cover" />
              : existingPreview || placeholderPreview || (
                <span className="flex flex-col items-center gap-1">
                  <ImagePlus size={20} strokeWidth={1.6} aria-hidden="true" />
                  <span className="text-[11px] font-medium leading-none">加图片</span>
                </span>
              )}
            {!hasVisual && placeholderPreview && (
              <span aria-hidden="true" className="absolute right-1.5 bottom-1.5 grid size-6 place-items-center rounded-full bg-panel text-ink shadow-panel ring-1 ring-line/80">
                <ImagePlus size={13} />
              </span>
            )}
          </button>
          {file && (
            <button type="button" disabled={disabled} aria-label="移除待上传图片"
              onClick={() => { setError(''); onChange(null) }}
              className="touch-square absolute -top-2 -right-2 grid size-8 place-items-center rounded-full hover:bg-subtle/50 disabled:opacity-55">
              <span className="grid size-6 place-items-center rounded-full border border-line bg-panel text-ink shadow-panel">
                <X size={13} aria-hidden="true" />
              </span>
            </button>
          )}
        </div>

        {aside ? <div className="min-w-0 flex-1">{aside}</div> : (
          <Button variant="secondary" size="small" disabled={disabled} onClick={openMenu}>
            {hasVisual ? '更换图片' : '选择或拍照'}
          </Button>
        )}
      </div>}

      {error && <p id={errorId} className="mt-2 text-xs text-danger" role="alert">{error}</p>}

      {menuOpen && (
        <Radix.Root open onOpenChange={(open) => { if (!open) setMenuOpen(false) }}>
          <Radix.Portal>
            <Radix.Overlay className="fixed inset-0 z-[80] bg-overlay" />
            <div className="pointer-events-none fixed inset-0 z-[80] grid place-items-center p-4 max-sm:items-end max-sm:p-0">
              <Radix.Content
                {...(!trigger ? { 'aria-describedby': undefined } : {})}
                className="dialog-enter dialog-sheet pointer-events-auto max-h-[92dvh] w-full max-w-sm overflow-y-auto overscroll-contain rounded-sheet border border-line bg-panel shadow-float max-sm:max-w-none max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0"
                onOpenAutoFocus={(event) => {
                  event.preventDefault()
                  ;(event.currentTarget as HTMLElement).querySelector('button')?.focus()
                }}
                onCloseAutoFocus={(event) => {
                  event.preventDefault()
                  if (focusTarget.current?.isConnected) focusTarget.current.focus()
                  else tileRef.current?.focus()
                }}>
                <div aria-hidden="true" className="mx-auto mt-2.5 h-1 w-9 rounded-full bg-control/35 sm:hidden" />
                <Radix.Title className="px-5 pt-3 text-base font-semibold">选择图片来源</Radix.Title>
                {trigger && <Radix.Description className="sr-only">选图后会自动上传并开始 AI 录入。</Radix.Description>}
                <div className="divide-y divide-line p-2 sm:p-2">
                  <button type="button" onClick={() => openSource('camera')}
                    className="touch-target flex min-h-12 w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium text-ink transition-colors hover:bg-rail focus-visible:-outline-offset-2">
                    <Camera size={18} strokeWidth={1.8} className="shrink-0 text-dim" aria-hidden="true" />
                    <span>拍照上传</span>
                  </button>
                  <button type="button" onClick={() => openSource('gallery')}
                    className="touch-target flex min-h-12 w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium text-ink transition-colors hover:bg-rail focus-visible:-outline-offset-2">
                    <Images size={18} strokeWidth={1.8} className="shrink-0 text-dim" aria-hidden="true" />
                    <span>从相册选择</span>
                  </button>
                  {file && (
                    <button type="button" onClick={() => { setError(''); onChange(null); setMenuOpen(false) }}
                      className="touch-target flex min-h-12 w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium text-danger transition-colors hover:bg-danger-bg focus-visible:-outline-offset-2">
                      <X size={18} strokeWidth={1.8} className="shrink-0" aria-hidden="true" />
                      <span>移除待上传照片</span>
                    </button>
                  )}
                </div>
                <div className="border-t border-line p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
                  <Button variant="ghost" className="w-full" onClick={() => setMenuOpen(false)}>取消</Button>
                </div>
              </Radix.Content>
            </div>
          </Radix.Portal>
        </Radix.Root>
      )}
    </div>
  )
}
