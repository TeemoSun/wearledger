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
  const width = variant === 'compact' ? 40 : 480
  return <img key={phase} src={src} loading={priority === 'high' ? 'eager' : 'lazy'} fetchPriority={priority} decoding="async"
    width={width} height={variant === 'contain' ? 600 : width} alt={alt} onError={() => void recover()}
    className={cn('size-full', variant === 'contain' ? 'object-contain' : 'object-cover')} />
}

export function GarmentImage({ garment, category, className, variant = 'cover', priority = 'auto', decorative = false }: {
  garment: Pick<Garment, 'name' | 'color_hex' | 'image_url' | 'thumb_url'>
  category?: Pick<Category, 'name' | 'group_name'>
  className?: string
  variant?: ImageVariant
  priority?: 'high' | 'auto'
  decorative?: boolean
}) {
  const url = variant === 'contain' ? garment.image_url || garment.thumb_url : garment.thumb_url || garment.image_url
  const fallback = <GarmentSilhouette category={category} color={garment.color_hex} variant={variant} />
  return (
    <div className={cn('overflow-hidden bg-rail', variant === 'cover' && 'aspect-square', className)}>
      {url ? <Photo key={url} src={url} alt={decorative || variant === 'compact' ? '' : garment.name} variant={variant} fallback={fallback} priority={priority} /> : fallback}
    </div>
  )
}
