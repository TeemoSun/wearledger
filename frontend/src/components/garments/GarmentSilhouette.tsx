import { useId, type CSSProperties } from 'react'
import { cn } from '@/lib/cn'
import { HEX_COLOR } from '@/lib/format'
import type { Category, CategoryGroup } from '@/types/api'
import tee from '@/assets/garment-previews/tee.webp'
import shirt from '@/assets/garment-previews/shirt.webp'
import hoodie from '@/assets/garment-previews/hoodie.webp'
import knit from '@/assets/garment-previews/knit.webp'
import thermal from '@/assets/garment-previews/thermal.webp'
import shell from '@/assets/garment-previews/shell.webp'
import puffer from '@/assets/garment-previews/puffer.webp'
import jacket from '@/assets/garment-previews/jacket.webp'
import coat from '@/assets/garment-previews/coat.webp'
import jeans from '@/assets/garment-previews/jeans.webp'
import trousers from '@/assets/garment-previews/trousers.webp'
import dress from '@/assets/garment-previews/dress.webp'
import skirt from '@/assets/garment-previews/skirt.webp'
import sport from '@/assets/garment-previews/sport.webp'
import shoe from '@/assets/garment-previews/shoe.webp'
import bag from '@/assets/garment-previews/bag.webp'

export type ImageVariant = 'cover' | 'contain' | 'compact'

const garments = {
  tee: { image: tee, tint: '#b88480' },
  shirt: { image: shirt, tint: '#b3ad99' },
  hoodie: { image: hoodie, tint: '#a794ad' },
  knit: { image: knit, tint: '#ba9b7b' },
  thermal: { image: thermal, tint: '#9b737a' },
  shell: { image: shell, tint: '#7f9487' },
  puffer: { image: puffer, tint: '#aeb9bb' },
  jacket: { image: jacket, tint: '#8f7268' },
  coat: { image: coat, tint: '#b3926e' },
  jeans: { image: jeans, tint: '#657d95' },
  trousers: { image: trousers, tint: '#807986' },
  dress: { image: dress, tint: '#916a7f' },
  skirt: { image: skirt, tint: '#9c8b75' },
  sport: { image: sport, tint: '#698084' },
  shoe: { image: shoe, tint: '#b3a99e' },
  bag: { image: bag, tint: '#986653' },
}

type SilhouetteKind = keyof typeof garments

const GROUP_FALLBACK: Record<CategoryGroup, SilhouetteKind> = {
  上装: 'tee',
  内搭: 'thermal',
  外套: 'jacket',
  下装: 'trousers',
  连身: 'dress',
  运动: 'sport',
  鞋履: 'shoe',
  配饰: 'bag',
}

function resolveKind(category?: Pick<Category, 'name' | 'group_name'>): SilhouetteKind {
  const name = category?.name ?? ''
  if (/衬衫|衬衣/.test(name)) return 'shirt'
  if (/卫衣|帽衫/.test(name)) return 'hoodie'
  if (/针织|毛衣|羊绒|开衫/.test(name)) return 'knit'
  if (/T恤|短袖|Polo|背心/i.test(name)) return 'tee'
  if (/秋衣|保暖|打底|内衣/.test(name)) return 'thermal'
  if (/冲锋衣|硬壳|滑雪/.test(name)) return 'shell'
  if (/羽绒|棉服|面包服/.test(name)) return 'puffer'
  if (/大衣|呢子|斗篷/.test(name) || (/风衣/.test(name) && !/夹克/.test(name))) return 'coat'
  if (/夹克|风衣|外套|西装/.test(name)) return 'jacket'
  if (/半身裙|百褶裙|牛仔裙|短裙|长裙/.test(name) && !/连衣/.test(name)) return 'skirt'
  if (/连衣裙|裙/.test(name)) return 'dress'
  if (/牛仔/.test(name)) return 'jeans'
  if (/休闲裤|运动裤|西裤|短裤|长裤|工装裤|裤/.test(name)) return 'trousers'
  if (/鞋|靴|sneaker/i.test(name)) return 'shoe'
  if (/运动|训练|瑜伽|跑步/.test(name)) return 'sport'
  if (/包|配饰|帽|围巾|腰带|袜/.test(name)) return 'bag'
  return GROUP_FALLBACK[category?.group_name ?? '上装']
}

function fabricRamp(channel: number, reflection: number) {
  // Keep extra headroom for bright whites and lift only the highlights on dark fabric.
  return [
    channel * 0.36 + reflection * 0.23,
    channel * 0.70 + reflection * 0.50,
    channel * 0.94 + 0.015 + reflection,
    channel * 0.76 + 0.215 + reflection * 0.60,
    channel * 0.50 + 0.50,
  ]
    .map((point) => point.toFixed(4)).join(' ')
}

export function GarmentSilhouette({
  category,
  color,
  variant,
}: {
  category?: Pick<Category, 'name' | 'group_name'>
  color: string
  variant: ImageVariant
}) {
  const filterId = useId()
  const kind = resolveKind(category)
  const garment = garments[kind]
  const input = color.trim()
  const tint = HEX_COLOR.test(input) ? input : garment.tint
  const digits = tint.length === 4 ? tint.slice(1).replace(/(.)/g, '$1$1') : tint.slice(1)
  const red = Number.parseInt(digits.slice(0, 2), 16) / 255
  const green = Number.parseInt(digits.slice(2, 4), 16) / 255
  const blue = Number.parseInt(digits.slice(4, 6), 16) / 255
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue
  const reflection = Math.max(0, 1 - luminance / 0.30) * 0.14

  return (
    <div aria-hidden="true" style={{ '--garment-tint': tint } as CSSProperties}
      className="garment-studio grid size-full min-h-0 place-items-center overflow-hidden">
      <svg
        key={kind}
        viewBox="0 0 240 280"
        focusable="false"
        className={cn('block', variant === 'compact' ? 'size-[94%]' : 'size-[87%] max-w-72 drop-shadow-[0_7px_8px_#1c161938]',
          variant !== 'compact' && 'garment-preview-enter')}
      >
        <defs>
          <filter id={filterId} x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feColorMatrix type="saturate" values="0" />
            <feComponentTransfer>
              <feFuncR type="table" tableValues={fabricRamp(red, reflection)} />
              <feFuncG type="table" tableValues={fabricRamp(green, reflection)} />
              <feFuncB type="table" tableValues={fabricRamp(blue, reflection)} />
            </feComponentTransfer>
          </filter>
        </defs>
        <image href={garment.image} width="240" height="280" filter={`url(#${filterId})`} />
      </svg>
    </div>
  )
}
