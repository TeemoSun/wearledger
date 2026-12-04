import { Eraser, Paintbrush, RotateCcw, Undo2 } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { ApiError, apiResponse, errorMessage, json } from '@/api/client'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Dialog } from '@/components/ui/Dialog'
import { cn } from '@/lib/cn'
import type { Garment } from '@/types/api'

type Point = [number, number]
type Stroke = { keep: boolean; points: Point[] }
const maxStrokes = 12
const center: Point = [0.5, 0.5]

function coordinate(value: number) {
  return Math.max(0, Math.min(0.9999, Math.round(value * 10_000) / 10_000))
}

function sampledPoints(strokes: Stroke[]) {
  return strokes.flatMap(({ points, keep }) => {
    const count = Math.min(points.length, 5)
    return Array.from({ length: count }, (_, index) => {
      const [x, y] = points[count === 1 ? 0 : Math.round(index * (points.length - 1) / (count - 1))]
      return [x, y, keep ? 1 : 0]
    })
  })
}

interface Props {
  garment: Garment
  onClose: () => void
  onSaved: () => void
  onDirtyChange: (dirty: boolean) => void
  onSaving: (saving: boolean) => void
}

export function GarmentCutoutDialog({ garment, onClose, onSaved, onDirtyChange, onSaving }: Props) {
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const [activeStroke, setActiveStroke] = useState<Stroke>()
  const [keep, setKeep] = useState(true)
  const [preview, setPreview] = useState('')
  const [previewing, setPreviewing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<{ message: string; stage: 'preview' | 'save'; conflict: boolean }>()
  const [imageLoaded, setImageLoaded] = useState(false)
  const [imageFailed, setImageFailed] = useState(false)
  const [compare, setCompare] = useState(false)
  const [discard, setDiscard] = useState(false)
  const [keyboardPoint, setKeyboardPoint] = useState<Point>()
  const request = useRef<AbortController | null>(null)
  const pointer = useRef<{ id: number; stroke: Stroke } | null>(null)
  const instructions = useId()
  const hasForeground = strokes.some((stroke) => stroke.keep)
  const busy = previewing || saving
  const canPaint = imageLoaded && !busy && strokes.length < maxStrokes
  const cutoutURL = preview || garment.cutout_url
  const path = `/garments/${garment.id}/image/cutout`

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  function input(next: Stroke[]) {
    return { image_path: garment.image_path, cutout_path: garment.cutout_path ?? '', points: sampledPoints(next) }
  }

  // The sidecar runs one inference at a time. A background AI job may hold the slot
  // for a full CPU pass, so a 503 here is usually a brief queue rather than a real failure.
  async function requestWithQueueRetry(path: string, init: RequestInit) {
    try {
      return await apiResponse(path, init)
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 503 || init.signal?.aborted) throw error
      await new Promise((resolve) => setTimeout(resolve, 1500))
      return apiResponse(path, init)
    }
  }

  async function updatePreview(next: Stroke[]) {
    setStrokes(next)
    onDirtyChange(next.length > 0)
    setFailure(undefined)
    if (!next.length) {
      setKeep(true)
      setPreview('')
      return
    }
    const controller = new AbortController()
    request.current = controller
    setPreviewing(true)
    try {
      const response = await requestWithQueueRetry(path + '/preview', { ...json('POST', input(next)), signal: controller.signal })
      const image = await response.blob()
      if (!controller.signal.aborted) setPreview(URL.createObjectURL(image))
    } catch (error) {
      if (!controller.signal.aborted) setFailure({ message: errorMessage(error), stage: 'preview', conflict: error instanceof ApiError && error.status === 409 })
    } finally {
      if (!controller.signal.aborted) setPreviewing(false)
    }
  }

  async function save() {
    setFailure(undefined)
    setSaving(true)
    onSaving(true)
    try {
      await requestWithQueueRetry(path, json('PUT', input(strokes)))
      onDirtyChange(false)
      onSaved()
    } catch (error) {
      setFailure({ message: errorMessage(error), stage: 'save', conflict: error instanceof ApiError && error.status === 409 })
    } finally {
      setSaving(false)
      onSaving(false)
    }
  }

  function close() {
    if (strokes.length) setDiscard(true)
    else onClose()
  }

  function pointAt(event: PointerEvent<HTMLDivElement>): Point {
    const rect = event.currentTarget.getBoundingClientRect()
    return [coordinate((event.clientX - rect.left) / rect.width), coordinate((event.clientY - rect.top) / rect.height)]
  }

  function startStroke(event: PointerEvent<HTMLDivElement>) {
    if (!canPaint || pointer.current || event.button !== 0) return
    event.preventDefault()
    setKeyboardPoint(undefined)
    event.currentTarget.setPointerCapture(event.pointerId)
    const stroke = { keep, points: [pointAt(event)] }
    pointer.current = { id: event.pointerId, stroke }
    setActiveStroke(stroke)
  }

  function extendStroke(event: PointerEvent<HTMLDivElement>) {
    const current = pointer.current
    if (!current || current.id !== event.pointerId) return
    const next = pointAt(event)
    const last = current.stroke.points.at(-1)!
    if (Math.hypot(next[0] - last[0], next[1] - last[1]) < 0.006) return
    current.stroke = { ...current.stroke, points: [...current.stroke.points, next] }
    setActiveStroke(current.stroke)
  }

  function endStroke(event: PointerEvent<HTMLDivElement>, commit: boolean) {
    const current = pointer.current
    if (!current || current.id !== event.pointerId) return
    if (commit) extendStroke(event)
    pointer.current = null
    setActiveStroke(undefined)
    if (commit) void updatePreview([...strokes, current.stroke])
  }

  function handleKeys(event: KeyboardEvent<HTMLDivElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.shiftKey) {
      event.preventDefault()
      if (!busy && strokes.length) void updatePreview(strokes.slice(0, -1))
      return
    }
    const [x, y] = keyboardPoint ?? center
    const step = event.shiftKey ? 0.1 : 0.025
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key]
    if (delta) {
      event.preventDefault()
      setKeyboardPoint([coordinate(x + delta[0]), coordinate(y + delta[1])])
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      if (canPaint) void updatePreview([...strokes, { keep, points: [[x, y]] }])
    }
  }

  const stage = 'grid min-h-[min(39dvh,24rem)] flex-1 place-items-center overflow-hidden rounded-lg border border-line'
  const imageSize = 'block max-h-[min(39dvh,24rem)] w-auto max-w-full select-none'
  const visibleStrokes = activeStroke ? [...strokes, activeStroke] : strokes

  return (
    <>
      <Dialog title="涂抹抠图" size="large" busy={saving} onClose={close} footer={
        <div className="flex justify-end gap-2">
          <Button disabled={saving} onClick={close}>取消</Button>
          <Button variant="primary" busy={saving} disabled={busy || !preview || !hasForeground || (failure?.stage === 'preview' || failure?.conflict)}
            onClick={() => void save()}>{saving ? '正在保存…' : '保存抠图'}</Button>
        </div>
      }>
        <div className="space-y-3 px-4 py-3 sm:space-y-4 sm:px-6 sm:py-4">
          <p id={instructions} className="text-sm leading-5 text-dim">在衣物内部涂一笔「保留」，再用「去除」标记多选的区域。松手后更新预览。</p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label="笔画工具" className="flex gap-1.5">
              <Button size="small" variant="ghost" aria-pressed={keep}
                className={keep ? 'border-positive/35 bg-positive-bg text-positive hover:bg-positive-bg hover:text-positive' : ''}
                onClick={() => { setKeep(true); setCompare(false) }}><Paintbrush size={15} aria-hidden="true" />保留</Button>
              <Button size="small" variant="ghost" aria-pressed={!keep} disabled={!hasForeground}
                className={!keep ? 'border-danger/35 bg-danger-bg text-danger hover:bg-danger-bg hover:text-danger' : ''}
                onClick={() => { setKeep(false); setCompare(false) }}><Eraser size={15} aria-hidden="true" />去除</Button>
            </div>
            <div className="flex gap-1">
              <Button size="small" variant="ghost" disabled={busy || !strokes.length}
                onClick={() => void updatePreview(strokes.slice(0, -1))}><Undo2 size={15} aria-hidden="true" />撤销</Button>
              <Button size="small" variant="ghost" disabled={busy || !strokes.length}
                onClick={() => void updatePreview([])}><RotateCcw size={15} aria-hidden="true" />重置</Button>
            </div>
          </div>
          <div className="flex gap-1 rounded-lg bg-rail p-1 sm:hidden" role="group" aria-label="查看方式">
            <Button size="small" variant={compare ? 'ghost' : 'secondary'} aria-pressed={!compare} className="flex-1"
              onClick={() => setCompare(false)}>编辑</Button>
            <Button size="small" variant={compare ? 'secondary' : 'ghost'} aria-pressed={compare} className="flex-1"
              onClick={() => setCompare(true)}>预览</Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
            <figure className={cn('flex min-w-0 flex-col gap-2', compare && 'max-sm:hidden')}>
              <figcaption className="hidden text-sm font-semibold sm:block">原图</figcaption>
              <div className={cn(stage, 'bg-rail')}>
                <div tabIndex={imageLoaded ? 0 : undefined} role="group" aria-label="抠图画布。方向键移动光标，空格标记"
                  aria-describedby={instructions} className={cn('relative max-w-full select-none', imageLoaded && 'touch-none', canPaint && 'cursor-crosshair')}
                  onPointerDown={startStroke} onPointerMove={extendStroke} onPointerUp={(event) => endStroke(event, true)}
                  onPointerCancel={(event) => endStroke(event, false)} onLostPointerCapture={(event) => endStroke(event, false)}
                  onKeyDown={handleKeys} onBlur={() => setKeyboardPoint(undefined)}>
                  {imageFailed ? <p role="alert" className="px-4 text-center text-sm text-danger">原图加载失败，请重新打开抠图。</p>
                    : <img src={garment.image_url} className={cn(imageSize, 'pointer-events-none',
                        cutoutURL && 'max-sm:opacity-45')} draggable={false} alt={garment.name}
                        onLoad={() => setImageLoaded(true)} onError={() => setImageFailed(true)} />}
                  {cutoutURL && imageLoaded && <img src={cutoutURL} alt="" draggable={false}
                    className="pointer-events-none absolute inset-0 size-full sm:hidden" />}
                  {imageLoaded && <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true"
                    className="pointer-events-none absolute inset-0 size-full">
                    {visibleStrokes.map(({ points, keep }, index) => {
                      const line = points.map(([x, y]) => `${x * 1000} ${y * 1000}`).join(' L ')
                      const path = `M ${line}${points.length === 1 ? ' l .01 .01' : ''}`
                      return <g key={index} fill="none" strokeLinecap="round" strokeLinejoin="round">
                        <path d={path} vectorEffect="non-scaling-stroke" strokeWidth={10} className="stroke-key-ink/80" />
                        <path d={path} vectorEffect="non-scaling-stroke" strokeWidth={7} className={keep ? 'stroke-positive' : 'stroke-danger'} />
                      </g>
                    })}
                  </svg>}
                  {keyboardPoint && <span aria-hidden="true" className="pointer-events-none absolute size-3 -translate-1/2 rounded-full border-2 border-panel bg-ink"
                    style={{ left: `${keyboardPoint[0] * 100}%`, top: `${keyboardPoint[1] * 100}%` }} />}
                </div>
              </div>
            </figure>
            <figure className={cn('flex min-w-0 flex-col gap-2', !compare && 'max-sm:hidden')}>
              <figcaption className="hidden text-sm font-semibold sm:block">抠图预览</figcaption>
              <div className={cn(stage, 'cutout-checker')} aria-busy={previewing}>
                {cutoutURL ? <img className={imageSize} src={cutoutURL} alt="抠图结果" draggable={false} />
                  : <p className="rounded-md bg-panel px-3 py-2 text-sm text-dim">涂画后将在这里显示结果</p>}
              </div>
            </figure>
          </div>
          {failure ? <div className="flex flex-wrap items-center gap-x-2 text-sm text-danger">
            <p role="alert">{failure.message}</p>
            {failure.stage === 'preview' && !failure.conflict &&
              <Button size="small" variant="ghost" onClick={() => void updatePreview(strokes)}>重试预览</Button>}
          </div> : <p role="status" className="min-h-5 text-xs leading-5 text-dim">
            {previewing ? '正在更新预览…' : strokes.length >= maxStrokes ? '笔画已满，可撤销或重置后继续。' : preview ? '预览已更新' : ''}
          </p>}
        </div>
      </Dialog>
      {discard && <ConfirmDialog title="放弃本次抠图？" description="本次笔画和预览将被清除。" action="放弃修改"
        cancel="继续编辑" onClose={() => setDiscard(false)} onConfirm={() => { onDirtyChange(false); onClose() }} />}
    </>
  )
}
