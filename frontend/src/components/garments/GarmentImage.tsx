import { useState } from 'react'
import { apiResponse } from '@/api/client'
import { cn } from '@/lib/cn'
import type { Category, Garment } from '@/types/api'
import { GarmentSilhouette, type ImageVariant } from './GarmentSilhouette'

function Photo({ src, alt, fallback, variant, priority }: {
  src: string; alt: string; fallback: React.ReactNode; variant: ImageVariant; priority: 'high' | 'auto'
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
  return <img key={phase} src={src} loading={priority === 'high' ? 'eager' : 'lazy'} fetchPriority={priority} decoding="async" width={480} height={640} alt={alt} onError={() => void recover()} className={cn('size-full', variant === 'contain' ? 'object-contain' : 'object-cover')} />
}

export function GarmentImage({ garment, category, className, variant = 'cover', priority = 'auto', decorative = false, showOriginal = false }: {
  garment: Pick<Garment, 'name' | 'color_hex' | 'image_url' | 'thumb_url' | 'cutout_url' | 'cutout_thumb_url'>
  category?: Pick<Category, 'name' | 'group_name'>
  className?: string
  variant?: ImageVariant
  priority?: 'high' | 'auto'
  decorative?: boolean
  showOriginal?: boolean
}) {
  const original = variant === 'contain' ? garment.image_url || garment.thumb_url : garment.thumb_url || garment.image_url
  const cutout = !showOriginal && (variant === 'contain' ? garment.cutout_url : garment.cutout_thumb_url)
  const url = cutout || original
  const fallback = <GarmentSilhouette category={category} color={garment.color_hex} variant={variant} />
  return (
    // DESIGN.md v2: 4:5 is the single source of truth for cover slots — callers must not
    // override aspect-* (was: callers passed sm:aspect-[4/5] against the 3/4 default, F2).
    <div className={cn('overflow-hidden bg-rail', variant === 'cover' && 'aspect-4/5', className)}>
      {url ? <Photo key={url} src={url} alt={decorative || variant === 'compact' ? '' : garment.name} variant={cutout ? 'contain' : variant} fallback={fallback} priority={priority} /> : fallback}
    </div>
  )
}
