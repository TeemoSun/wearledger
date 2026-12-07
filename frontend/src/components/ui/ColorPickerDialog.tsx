import { Pipette } from 'lucide-react'
import { useId, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { Button } from './Button'
import { Dialog } from './Dialog'
import { Input } from './Input'

interface Hsv { h: number; s: number; v: number }

type EyeDropperLike = { open: () => Promise<{ sRGBHex: string }> }
const EyeDropper = (globalThis as { EyeDropper?: new () => EyeDropperLike }).EyeDropper

function clamp(value: number, max = 1) {
  return Math.min(max, Math.max(0, value))
}

function rgbToHsv(r: number, g: number, b: number): Hsv {
  const max = Math.max(r, g, b)
  const delta = max - Math.min(r, g, b)
  const h = delta === 0 ? 0 : (max === r ? (g - b) / delta + (g < b ? 6 : 0)
    : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4) * 60
  return { h, s: max === 0 ? 0 : delta / max, v: max / 255 }
}

function hsvToRgb({ h, s, v }: Hsv): [number, number, number] {
  const sector = Math.floor(h / 60) % 6
  const f = h / 60 - Math.floor(h / 60)
  const p = v * (1 - s)
  const q = v * (1 - f * s)
  const t = v * (1 - (1 - f) * s)
  const [r, g, b] = [
    [v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q],
  ][sector]
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)]
}

function toHex({ h, s, v }: Hsv) {
  const [r, g, b] = hsvToRgb({ h, s, v })
  return '#' + [r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('')
}

function parseHex(value: string): Hsv | null {
  const match = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(value.trim())
  if (!match) return null
  const digits = match[1].length === 3 ? match[1].replace(/./g, '$&$&') : match[1]
  const int = Number.parseInt(digits, 16)
  return rgbToHsv((int >> 16) & 255, (int >> 8) & 255, int & 255)
}

interface ColorPickerDialogProps {
  color: string
  onClose: () => void
  onSelect: (hex: string) => void
}

export function ColorPickerDialog({ color, onClose, onSelect }: ColorPickerDialogProps) {
  const initial = parseHex(color) ?? parseHex('#5d709a')!
  const [hsv, setHsv] = useState(initial)
  const [hexDraft, setHexDraft] = useState(toHex(initial))
  const [hexInvalid, setHexInvalid] = useState(false)
  const hexErrorId = useId()
  const areaRef = useRef<HTMLDivElement>(null)
  const hexRef = useRef<HTMLInputElement>(null)
  const previewHex = toHex(hsv)
  const hueHex = toHex({ ...hsv, s: 1, v: 1 })
  const rgb = hsvToRgb(hsv)

  function updateHsv(next: Hsv) {
    setHsv(next)
    setHexDraft(toHex(next))
    setHexInvalid(false)
  }

  function changeHexDraft(value: string) {
    setHexDraft(value)
    setHexInvalid(false)
    const parsed = parseHex(value)
    if (parsed) setHsv(parsed)
  }

  function confirmColor() {
    if (!parseHex(hexDraft)) {
      setHexInvalid(true)
      hexRef.current?.focus()
      return
    }
    onSelect(previewHex)
  }

  function changeChannel(index: number, value: number) {
    const channels = [...rgb]
    channels[index] = clamp(Math.round(Number.isNaN(value) ? 0 : value), 255)
    updateHsv(rgbToHsv(...channels as [number, number, number]))
  }

  async function pickFromScreen() {
    if (!EyeDropper) return
    try {
      const parsed = parseHex((await new EyeDropper().open()).sRGBHex)
      if (parsed) updateHsv(parsed)
    } catch {
      // 用户中断取色，保持当前颜色。
    }
  }

  function applyAreaPoint(event: ReactPointerEvent<HTMLDivElement>) {
    const rect = areaRef.current?.getBoundingClientRect()
    if (!rect) return
    updateHsv({
      ...hsv,
      s: clamp((event.clientX - rect.left) / rect.width),
      v: clamp(1 - (event.clientY - rect.top) / rect.height),
    })
  }

  return (
    <Dialog title="自定义颜色" description="点按、拖动或用方向键选色，也可以输入色值。" size="small" priority onClose={onClose} footer={
      <div className="grid grid-cols-2 gap-2.5 sm:flex sm:justify-end">
        <Button variant="secondary" onClick={onClose}>取消</Button>
        <Button variant="primary" onClick={confirmColor}>使用此颜色</Button>
      </div>
    }>
      <div className="space-y-3 px-4 py-4 sm:px-6 sm:py-5">
        <div ref={areaRef} tabIndex={0} role="group" aria-label="饱和度与明度"
          className="relative aspect-[16/10] w-full cursor-crosshair touch-none select-none rounded-xl border border-line"
          style={{ backgroundColor: hueHex }}
          onPointerDown={(event) => {
            try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* 指针可能已失效 */ }
            applyAreaPoint(event)
          }}
          onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) applyAreaPoint(event) }}
          onKeyDown={(event) => {
            const step = event.shiftKey ? 0.1 : 0.02
            const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[event.key]
            if (!delta) return
            event.preventDefault()
            updateHsv({ ...hsv, s: clamp(hsv.s + delta[0]), v: clamp(hsv.v + delta[1]) })
          }}>
          <div aria-hidden="true" className="absolute inset-0 rounded-[inherit]" style={{ background: 'linear-gradient(to right, #fff, rgb(255 255 255 / 0))' }} />
          <div aria-hidden="true" className="absolute inset-0 rounded-[inherit]" style={{ background: 'linear-gradient(to top, #000, rgb(0 0 0 / 0))' }} />
          <span aria-hidden="true" className="pointer-events-none absolute size-4 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(15_15_25/0.3)] sm:size-5"
            style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, translate: '-50% -50%', backgroundColor: previewHex }} />
        </div>
        <input type="range" className="hue-slider" aria-label="色相" min="0" max="360" step="1"
          value={Math.round(hsv.h)} onChange={(event) => updateHsv({ ...hsv, h: Number(event.target.value) })}
          style={{ '--hue-thumb': hueHex } as CSSProperties} />
        <div className="flex items-center gap-2.5">
          <span aria-hidden="true" className="size-10 shrink-0 rounded-xl border border-line" style={{ backgroundColor: previewHex }} />
          <Input ref={hexRef} name="hex" aria-label="十六进制色值" spellCheck={false} value={hexDraft} className="min-w-0 flex-1"
            aria-invalid={hexInvalid} aria-describedby={hexInvalid ? hexErrorId : undefined}
            onChange={(event) => changeHexDraft(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); confirmColor() } }} />
          {EyeDropper && (
            <Button size="icon" variant="secondary" aria-label="从屏幕吸取颜色" title="从屏幕吸取颜色"
              className="max-sm:hidden" onClick={() => void pickFromScreen()}>
              <Pipette size={18} aria-hidden="true" />
            </Button>
          )}
        </div>
        {hexInvalid && <p id={hexErrorId} role="alert" className="text-sm text-danger">请输入 3 位或 6 位十六进制色值，例如 #A24E2C。</p>}
        <div className="grid grid-cols-3 gap-2">
          {(['R', 'G', 'B'] as const).map((label, index) => (
            <div key={label} className="relative">
              <Input type="number" min="0" max="255" step="1" inputMode="numeric" aria-label={`${label} 分量`} value={rgb[index]}
                className="pr-7" onFocus={(event) => event.target.select()}
                onChange={(event) => changeChannel(index, Number(event.target.value))} />
              <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-2.5 grid content-center text-xs font-medium text-dim">{label}</span>
            </div>
          ))}
        </div>
      </div>
    </Dialog>
  )
}
