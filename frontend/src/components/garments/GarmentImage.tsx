import { useState, type CSSProperties } from 'react'
import { apiResponse } from '@/api/client'
import { groupIcons } from '@/lib/catalog'
import { cn } from '@/lib/cn'
import { HEX_COLOR } from '@/lib/format'
import type { CategoryGroup, Garment } from '@/types/api'

const silhouettes: Record<CategoryGroup, { outline: string; stitches: string }> = {
  上装: {
    outline: 'M74 54 94 46c5 12 14 17 26 17s21-5 26-17l20 8 35 30-21 28-19-12v70H79v-70l-19 12-21-28Z',
    stitches: 'M79 157h82M52 77l21 27m115-27-21 27M97 48c5 15 14 22 23 22s18-7 23-22',
  },
  内搭: {
    outline: 'm77 53 25-8c4 13 10 19 18 19s14-6 18-19l25 8 18 22 17 88-24 5-16-70v76H82V98l-16 70-24-5 17-88Z',
    stitches: 'M82 161h76M47 150l22 5m102 0 22-5M97 47c5 16 13 24 23 24s18-8 23-24',
  },
  外套: {
    outline: 'm93 50 10-15h34l10 15 22 9 19 31 12 76-25 5-16-69v78H81v-78l-16 69-25-5 12-76 19-31Z',
    stitches: 'M120 54v126M93 50l20 23 7-19 7 19 20-23M92 130l14-10m28 0 14 10M81 168h78',
  },
  下装: {
    outline: 'M75 49h90l12 124h-42l-15-82-15 82H63Z',
    stitches: 'M74 61h92m-65 2c-2 14-13 20-29 20m67-20c2 14 13 20 29 20m-48-21v24m-56 75h43m26 0h43',
  },
  连身: {
    outline: 'm91 44 14-5c2 13 8 21 15 21s13-8 15-21l14 5 9 30-16 9 7 21 29 60c-32 21-84 21-116 0l29-60 7-21-16-9Z',
    stitches: 'M90 108h60m-49 0-13 53m50-53 13 53M68 155c25 14 79 16 104 0',
  },
  运动: {
    outline: 'm71 57 24-11c5 14 13 19 25 19s20-5 25-19l24 11 31 27-21 27-19-12v68H80V99l-19 12-21-27Z',
    stitches: 'm73 57 19 27v41m75-68-19 27v41M80 151h80m-49-59h18',
  },
  鞋履: {
    outline: 'M47 127c9-8 18-19 25-38 11 14 24 20 39 18l18-25c10 13 23 24 37 31l22 7c10 3 16 10 16 19v12H36v-11c0-6 4-10 11-13Z',
    stitches: 'M36 139h168m-85-33 16 8m-8-20 17 10m-44 10-8 17m59-12 22 9',
  },
  配饰: {
    outline: 'M67 86h106l12 80H55Zm30 0V67a23 23 0 0 1 46 0v19',
    stitches: 'M64 149h112M90 99h14m32 0h14m-58 22h56',
  },
}

function Silhouette({ group = '上装', color, compact }: { group?: CategoryGroup; color: string; compact?: boolean }) {
  const { outline, stitches } = silhouettes[group]
  const Icon = groupIcons[group]
  const style = { '--garment-tint': HEX_COLOR.test(color) ? color : 'var(--series)' } as CSSProperties
  return (
    <div aria-hidden="true" style={style} className="relative grid size-full place-items-center bg-[color-mix(in_srgb,var(--garment-tint)_13%,var(--rail))]">
      <svg viewBox="0 0 240 220" fill="none" className={compact ? 'w-full' : 'w-[74%] max-w-56'}>
        <path d={outline} fill="color-mix(in srgb, var(--garment-tint) 26%, var(--panel))" stroke="color-mix(in srgb, var(--garment-tint) 55%, var(--dim))" strokeWidth="2" strokeLinejoin="round" />
        <path d={stitches} stroke="color-mix(in srgb, var(--garment-tint) 55%, var(--dim))" opacity=".65" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {!compact && <span className="absolute right-3 bottom-3 grid size-8 place-items-center rounded-md border border-line bg-panel text-dim">
        <Icon size={15} strokeWidth={1.65} />
      </span>}
    </div>
  )
}

function Photo({ src, name, fallback, compact, lazy }: {
  src: string; name: string; fallback: React.ReactNode; compact?: boolean; lazy: boolean
}) {
  const [phase, setPhase] = useState<'initial' | 'checking' | 'retry' | 'missing'>('initial')

  async function recover() {
    if (phase === 'retry') { setPhase('missing'); return }
    if (phase !== 'initial') return
    setPhase('checking')
    try {
      await apiResponse(src.slice('/api'.length), { method: 'HEAD' })
      setPhase('retry')
    } catch {
      setPhase('missing')
    }
  }

  if (phase === 'checking' || phase === 'missing') return fallback
  return <img key={phase} src={src} loading={lazy ? 'lazy' : 'eager'} fetchPriority={lazy ? 'auto' : 'high'} decoding="async" width={480} height={640} alt={compact ? '' : name} onError={() => void recover()} className="size-full object-cover" />
}

export function GarmentImage({ garment, group, className, original = false, compact = false, eager = false }: {
  garment: Pick<Garment, 'name' | 'color_hex' | 'image_url' | 'thumb_url'>
  group?: CategoryGroup; className?: string; original?: boolean; compact?: boolean; eager?: boolean
}) {
  const url = original ? garment.image_url || garment.thumb_url : garment.thumb_url || garment.image_url
  const fallback = <Silhouette group={group} color={garment.color_hex} compact={compact} />
  return (
    <div className={cn('aspect-[3/4] overflow-hidden bg-rail', className)}>
      {url ? <Photo key={url} src={url} name={garment.name} compact={compact} fallback={fallback} lazy={!eager} /> : fallback}
    </div>
  )
}
