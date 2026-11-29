import { useId, type CSSProperties, type ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { HEX_COLOR } from '@/lib/format'
import type { Category, CategoryGroup } from '@/types/api'

export type ImageVariant = 'cover' | 'contain' | 'compact'

type SilhouetteKind =
  | 'tee'
  | 'shirt'
  | 'hoodie'
  | 'knit'
  | 'thermal'
  | 'shell'
  | 'puffer'
  | 'jacket'
  | 'coat'
  | 'jeans'
  | 'trousers'
  | 'dress'
  | 'skirt'
  | 'sport'
  | 'shoe'
  | 'bag'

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
  if (/T恤|短袖|Polo|polo|背心/.test(name)) return 'tee'
  if (/秋衣|保暖|打底|内衣/.test(name)) return 'thermal'
  if (/冲锋衣|硬壳|滑雪/.test(name)) return 'shell'
  if (/羽绒|棉服|面包服/.test(name)) return 'puffer'
  if (/大衣|呢子|风衣斗篷/.test(name)) return 'coat'
  if (/夹克|风衣|外套|西装/.test(name)) return 'jacket'
  if (/牛仔/.test(name)) return 'jeans'
  if (/休闲裤|运动裤|西裤|短裤|长裤|工装裤|裤/.test(name)) return 'trousers'
  if (/半身裙/.test(name) && !/连衣/.test(name)) return 'skirt'
  if (/连衣裙|裙/.test(name)) return 'dress'
  if (/运动|训练|瑜伽|跑步/.test(name)) return 'sport'
  if (/鞋|靴|sneaker|运动鞋|皮鞋|凉鞋/.test(name)) return 'shoe'
  if (/包|配饰|帽|围巾|腰带|袜/.test(name)) return 'bag'
  return GROUP_FALLBACK[category?.group_name ?? '上装']
}

const EDGE_STROKE = 'var(--garment-edge)'
const CREASE_STROKE = 'var(--garment-crease)'
const STITCH_STROKE = 'var(--garment-stitch)'
const INNER_CAVITY = 'var(--garment-cavity)'
const FOLD_SHADE = 'var(--garment-fold)'
const SHEEN = 'var(--garment-sheen)'

interface ShapeProps {
  fill: string
  compact: boolean
}

function TeeShape({ fill, compact }: ShapeProps) {
  return (
    <g>
      <path d="M93 68c11-7 43-7 54 0-9 18-45 18-54 0Z" fill={INNER_CAVITY} />
      <path
        d="M92 68c-12 4-28 9-38 15-5 3-9 8-12 14L30 124l29 15 15-24c1 36 0 72-1 107 28 5 66 5 94 0-1-35-2-71-1-107l15 24 29-15-12-27c-3-6-7-11-12-14-10-6-26-11-38-15-9 19-47 19-56 0Z"
        fill={fill}
        stroke={EDGE_STROKE}
        strokeWidth={compact ? 2.4 : 1.15}
        strokeLinejoin="round"
      />
      {/* Subtle underarm & hem fabric folds */}
      <path d="M74 115c4-7 4-17 0-27m92 27c-4-7-4-17 0-27" stroke={FOLD_SHADE} strokeWidth={compact ? 3 : 2.5} strokeLinecap="round" fill="none" />
      <path d="M86 70c11 23 57 23 68 0" stroke={CREASE_STROKE} strokeWidth={compact ? 2.6 : 1.5} strokeLinecap="round" fill="none" />
      {!compact && (
        <path
          d="M92 68c10 18 46 18 56 0m-114 52 27 13m145-13-27 13M74 214c28 4 64 4 92 0"
          stroke={STITCH_STROKE}
          strokeWidth="1"
          strokeLinecap="round"
          fill="none"
        />
      )}
    </g>
  )
}

function ShirtShape({ fill, compact }: ShapeProps) {
  return (
    <g>
      <path d="M96 58c10-6 38-6 48 0l-3 18c-13 6-29 6-42 0Z" fill={INNER_CAVITY} />
      <path
        d="M95 59c-14 5-28 10-39 17-6 3-10 9-12 17L30 184l24 5 14-76c2-1 4-2 6-2 1 37 0 76 0 110 23 11 69 11 92 0 0-34-1-73 0-110 2 0 4 1 6 2l14 76 24-5-14-91c-2-8-6-14-12-17-11-7-25-12-39-17-8 10-42 10-50 0Z"
        fill={fill}
        stroke={EDGE_STROKE}
        strokeWidth={compact ? 2.4 : 1.15}
        strokeLinejoin="round"
      />
      {/* Clean center button placket */}
      <path d="M116 74h8v153h-8Z" fill={SHEEN} stroke={STITCH_STROKE} strokeWidth={compact ? 1.5 : 0.9} />
      {/* Tailored two-piece spread collar */}
      <path
        d="M95 59 83 84l33-10-4-10c-8-1-13-2-17-5Zm50 0 12 25-33-10 4-10c8-1 13-2 17-5Z"
        fill={fill}
        stroke={CREASE_STROKE}
        strokeWidth={compact ? 2.1 : 1.15}
        strokeLinejoin="round"
      />
      <path
        d="M95 59 83 84l33-10-4-10c-8-1-13-2-17-5Zm50 0 12 25-33-10 4-10c8-1 13-2 17-5Z"
        fill={SHEEN}
      />
      {!compact && (
        <>
          <path d="M59 84q61 11 122 0m-47 21v21l10 5 10-5v-21Z" stroke={STITCH_STROKE} strokeWidth="1" fill="none" />
          <path d="m32 172 24 4m152-4-24 4" stroke={CREASE_STROKE} strokeWidth="1.2" strokeLinecap="round" />
          {[91, 118, 145, 172, 199].map((cy) => (
            <circle key={cy} cx={120} cy={cy} r={2} fill={CREASE_STROKE} />
          ))}
        </>
      )}
    </g>
  )
}

function HoodieShape({ fill, compact }: ShapeProps) {
  return (
    <g>
      <path
        d="M88 73c-6-20 8-34 32-34s38 14 32 34c12 5 26 11 34 18 7 6 11 14 13 24l10 71c0 4-3 7-7 7l-17 2c-4 0-6-3-7-8l-11-69c1 35 1 70 1 104H72c0-34 0-69 1-104L62 187c-1 5-3 8-7 8l-17-2c-4 0-7-3-7-7l10-71c2-10 6-18 13-24 8-7 22-13 34-18Z"
        fill={fill}
        stroke={EDGE_STROKE}
        strokeWidth={compact ? 2.4 : 1.15}
        strokeLinejoin="round"
      />
      {/* Cozy nestled hood bowl + deep interior */}
      <path d="M90 73c-3-19 8-30 30-30s33 11 30 30c-12 10-48 10-60 0Z" fill={INNER_CAVITY} />
      <path d="M88 73c12 12 29 12 39 5m25-5c-11 12-28 13-40 6" stroke={CREASE_STROKE} strokeWidth={compact ? 2.2 : 1.3} strokeLinecap="round" fill="none" />
      {/* Kangaroo pocket with rounded top curve & ribbed trims */}
      <path d="M92 155q28 2 56 0l8 41H84Z" fill={FOLD_SHADE} stroke={STITCH_STROKE} strokeWidth={compact ? 1.8 : 1} strokeLinejoin="round" />
      <path d="M72 206h96v16H72Zm-39-30 26 3m148-3-26 3" fill={FOLD_SHADE} stroke={STITCH_STROKE} strokeWidth={compact ? 1.5 : 1} />
      {!compact && (
        <path d="M113 84q-2 15-3 28m17-28q2 15 3 28" stroke={CREASE_STROKE} strokeWidth="1.6" strokeLinecap="round" />
      )}
    </g>
  )
}

function KnitShape({ fill, compact }: ShapeProps) {
  return (
    <g>
      <path d="M91 61c11-6 47-6 58 0-8 17-50 17-58 0Z" fill={INNER_CAVITY} />
      <path
        d="M90 61c-10 5-28 13-36 20-8 7-12 16-14 27l-9 74c-1 4 2 6 6 7l18 2c4 0 6-3 7-8l10-66c1 35 1 70 2 105 22 4 70 4 92 0 1-35 1-70 2-105l10 66c1 5 3 8 7 8l18-2c4-1 7-3 6-7l-9-74c-2-11-6-20-14-27-8-7-26-15-36-20-9 21-51 21-60 0Z"
        fill={fill}
        stroke={EDGE_STROKE}
        strokeWidth={compact ? 2.4 : 1.15}
        strokeLinejoin="round"
      />
      {/* Cozy plush ribbed crew neck & raglan seams */}
      <path d="M85 64c12 22 58 22 70 0" stroke={CREASE_STROKE} strokeWidth={compact ? 2.6 : 1.7} strokeLinecap="round" fill="none" />
      <path d="M92 71 72 117m76-46 20 46" stroke={CREASE_STROKE} strokeWidth={compact ? 2 : 1.2} strokeLinecap="round" />
      <path d="M74 206c22 3 70 3 92 0v16c-22 4-70 4-92 0Z" fill={FOLD_SHADE} stroke={STITCH_STROKE} strokeWidth={compact ? 1.5 : 1} />
      {!compact && (
        <path
          d="M34 173l25 3m147-3-25 3M84 210v11m12-10v11m12-11v11m12-11v11m12-11v11m12-11v11m12-11v11"
          stroke={STITCH_STROKE}
          strokeWidth="1"
          strokeLinecap="round"
        />
      )}
    </g>
  )
}

function ThermalShape({ fill, compact }: ShapeProps) {
  return (
    <g>
      <path d="M96 62c9-5 39-5 48 0-7 15-41 15-48 0Z" fill={INNER_CAVITY} />
      <path
        d="M95 62c-12 5-25 10-35 16-6 3-10 9-11 16L37 184l21 4 14-74 7-2c2 37 1 74 1 110 21 4 59 4 80 0 0-36-1-73 1-110l7 2 14 74 21-4-12-90c-1-7-5-13-11-16-10-6-23-11-35-16-9 17-41 17-50 0Z"
        fill={fill}
        stroke={EDGE_STROKE}
        strokeWidth={compact ? 2.4 : 1.15}
        strokeLinejoin="round"
      />
      <path d="M91 65c11 19 47 19 58 0" stroke={CREASE_STROKE} strokeWidth={compact ? 2.2 : 1.3} strokeLinecap="round" fill="none" />
      {!compact && (
        <path d="M95 65 79 111m66-46 16 46m-79 97c21 3 55 3 76 0m-118-32 20 4m144-4-20 4" stroke={STITCH_STROKE} strokeWidth="1" strokeLinecap="round" />
      )}
    </g>
  )
}

function ShellShape({ fill, compact }: ShapeProps) {
  return (
    <g>
      {/* Articulated alpine hood opening */}
      <path d="M90 66c-2-19 9-30 30-30s32 11 30 30Z" fill={INNER_CAVITY} stroke={EDGE_STROKE} strokeWidth={compact ? 2.1 : 1.1} />
      <path
        d="M95 57q25 7 50 0c14 6 29 12 39 19 7 4 11 10 13 18l11 91-26 4-14-75-3-1v109c-24 6-66 6-90 0V113l-3 1-14 75-26-4 11-91c2-8 6-14 13-18 10-7 25-13 39-19Z"
        fill={fill}
        stroke={EDGE_STROKE}
        strokeWidth={compact ? 2.4 : 1.15}
        strokeLinejoin="round"
      />
      {/* High protective storm funnel */}
      <path d="M94 56q26 7 52 0l3 21q-29 9-58 0Z" fill={fill} stroke={CREASE_STROKE} strokeWidth={compact ? 2.1 : 1.2} strokeLinejoin="round" />
      <path d="M94 56q26 7 52 0l3 21q-29 9-58 0Z" fill={SHEEN} />
      {/* Sealed center zip & chest map zip */}
      <path d="M120 63v164m13-65 20 6" stroke={CREASE_STROKE} strokeWidth={compact ? 2.3 : 1.4} strokeLinecap="round" />
      {!compact && (
        <>
          <path d="M87 148v34m66-34v34M75 113q13-24 22-34m68 34q-13-24-22-34" stroke={STITCH_STROKE} strokeWidth="1.2" strokeLinecap="round" />
          <path d="m34 175 24 3m148-3-24 3" stroke={CREASE_STROKE} strokeWidth="1.2" strokeLinecap="round" />
        </>
      )}
    </g>
  )
}

function PufferShape({ fill, compact }: ShapeProps) {
  return (
    <g>
      <path d="M91 66c0-15 10-21 29-21s29 6 29 21c-10 8-48 8-58 0Z" fill={INNER_CAVITY} stroke={EDGE_STROKE} strokeWidth={compact ? 2.2 : 1.1} />
      <path
        d="M90 66c-12 4-28 11-36 18-8 7-11 16-14 27l-9 72c1 7 8 10 21 9l18-76c2 4 3 10 3 17-3 11-3 18 0 29-3 11-3 18 0 29-3 11-3 18 1 28 24 5 68 5 92 0 4-10 4-17 1-28 3-11 3-18 0-29 3-11 3-18 0-29 0-7 1-13 3-17l18 76c13 1 20-2 21-9l-9-72c-3-11-6-20-14-27-8-7-24-14-36-18-10 9-50 9-60 0Z"
        fill={fill}
        stroke={EDGE_STROKE}
        strokeWidth={compact ? 2.4 : 1.15}
        strokeLinejoin="round"
      />
      <path d="M90 66c-2-14 8-20 30-20s32 6 30 20c-12 9-48 9-60 0Z" fill={fill} stroke={CREASE_STROKE} strokeWidth={compact ? 2 : 1.1} />
      {/* Pillowy quilted baffle channels */}
      <path
        d="M73 103q47 7 94 0m-94 30q47 7 94 0m-94 30q47 7 94 0m-94 30q47 7 94 0"
        stroke={CREASE_STROKE}
        strokeWidth={compact ? 2 : 1.25}
        fill="none"
      />
      {!compact && (
        <>
          <path d="M77 108q43 6 86 0m-86 30q43 6 86 0m-86 30q43 6 86 0m-86 30q43 6 86 0" stroke={SHEEN} strokeWidth="3.5" strokeLinecap="round" fill="none" />
          <path d="m42 110 26 7m-31 19 25 7m-30 19 25 7m141-59-26 7m31 19-25 7m30 19-25 7" stroke={CREASE_STROKE} strokeWidth="1.2" strokeLinecap="round" />
        </>
      )}
      <path d="M120 71v151" stroke={CREASE_STROKE} strokeWidth={compact ? 2 : 1.2} />
    </g>
  )
}

function JacketShape({ fill, compact }: ShapeProps) {
  return (
    <g>
      <path d="M95 57q25 11 50 0l-3 18q-22 10-44 0Z" fill={INNER_CAVITY} />
      <path
        d="M95 58c-14 5-28 11-39 17-6 4-10 10-12 18L32 184l24 4 14-75 4-1v110h92V112l4 1 14 75 24-4-12-91c-2-8-6-14-12-18-11-6-25-12-39-17-8 11-42 11-50 0Z"
        fill={fill}
        stroke={EDGE_STROKE}
        strokeWidth={compact ? 2.4 : 1.15}
        strokeLinejoin="round"
      />
      <path
        d="M95 58 83 84l33-11-4-10c-8-1-13-2-17-5Zm50 0 12 26-33-11 4-10c8-1 13-2 17-5Z"
        fill={fill}
        stroke={CREASE_STROKE}
        strokeWidth={compact ? 2.1 : 1.15}
        strokeLinejoin="round"
      />
      <path d="M120 73v149" stroke={CREASE_STROKE} strokeWidth={compact ? 2.2 : 1.3} />
      <path d="M74 208h92v14H74Z" fill={FOLD_SHADE} stroke={STITCH_STROKE} strokeWidth={compact ? 1.5 : 1} />
      {!compact && (
        <path d="m86 155 15 24m53-24-15 24M58 86c7 11 12 19 16 26m108-26c-7 11-12 19-16 26" stroke={CREASE_STROKE} strokeWidth="1.2" strokeLinecap="round" fill="none" />
      )}
    </g>
  )
}

function CoatShape({ fill, compact }: ShapeProps) {
  return (
    <g>
      <path d="M98 48q22 9 44 0l-22 72Z" fill={INNER_CAVITY} />
      <path
        d="M98 48c-15 6-30 12-42 19-6 4-10 10-11 19L34 192l23 4 15-84 4-1-8 133h104l-8-133 4 1 15 84 23-4-11-106c-1-9-5-15-11-19-12-7-27-13-42-19-8 7-34 7-42 0Z"
        fill={fill}
        stroke={EDGE_STROKE}
        strokeWidth={compact ? 2.4 : 1.15}
        strokeLinejoin="round"
      />
      {/* Tailored notched lapels */}
      <path
        d="M98 48 86 76l11 4-7 12 30 26V76l-22-28Zm44 0 12 28-11 4 7 12-30 26V76l22-28Z"
        fill={fill}
        stroke={CREASE_STROKE}
        strokeWidth={compact ? 2.1 : 1.15}
        strokeLinejoin="round"
      />
      <path d="M120 118v126" stroke={CREASE_STROKE} strokeWidth={compact ? 2 : 1.2} />
      {!compact && (
        <>
          <circle cx={114} cy={136} r={2.8} fill={CREASE_STROKE} />
          <circle cx={114} cy={162} r={2.8} fill={CREASE_STROKE} />
          <path d="M80 168h22v7H80Zm58 0h22v7h-22Z" fill={FOLD_SHADE} stroke={STITCH_STROKE} strokeWidth="1" />
          <path d="m36 180 23 4m145-4-23 4" stroke={STITCH_STROKE} strokeWidth="1" />
        </>
      )}
    </g>
  )
}

function JeansShape({ fill, compact }: ShapeProps) {
  return (
    <g>
      <path
        d="M76 42q44 5 88 0c4 20 8 38 7 64l7 138h-41l-17-112-17 112H62l7-138c-1-26 3-44 7-64Z"
        fill={fill}
        stroke={EDGE_STROKE}
        strokeWidth={compact ? 2.4 : 1.15}
        strokeLinejoin="round"
      />
      <path d="M75 56q45 5 90 0M63 232h41m32 0h41" stroke={CREASE_STROKE} strokeWidth={compact ? 2.2 : 1.3} fill="none" />
      <path d="M120 57v36q0 10-9 12m-35-31q20-2 23-18m65 18q-20-2-23-18" stroke={CREASE_STROKE} strokeWidth={compact ? 2 : 1.2} strokeLinecap="round" fill="none" />
      {!compact && (
        <>
          <circle cx={120} cy={49} r={2.6} fill={CREASE_STROKE} />
          <path d="M87 43v13m20-12v13m26-13v13m20-14v13m-10 7h15v9" stroke={STITCH_STROKE} strokeWidth="1" strokeLinecap="round" fill="none" />
        </>
      )}
    </g>
  )
}

function TrousersShape({ fill, compact }: ShapeProps) {
  return (
    <g>
      <path
        d="M78 42q42 4 84 0c4 20 7 38 6 64l7 138h-39l-16-114-16 114H65l7-138c-1-26 2-44 6-64Z"
        fill={fill}
        stroke={EDGE_STROKE}
        strokeWidth={compact ? 2.4 : 1.15}
        strokeLinejoin="round"
      />
      <path d="M77 54q43 4 86 0m-48-10h14v9h-14Z" stroke={CREASE_STROKE} strokeWidth={compact ? 2 : 1.2} fill="none" />
      <path d="M95 57 86 238m50-181 9 181" stroke={CREASE_STROKE} strokeWidth={compact ? 1.8 : 1.1} strokeLinecap="round" />
      {!compact && (
        <path d="M103 57v18m34-18v18M76 74l7 23m81-23-7 23" stroke={STITCH_STROKE} strokeWidth="1.1" strokeLinecap="round" />
      )}
    </g>
  )
}

function DressShape({ fill, compact }: ShapeProps) {
  return (
    <g>
      <path d="M97 46q23-4 46 0-10 18-46 0Z" fill={INNER_CAVITY} />
      <path
        d="M96 46 82 52c3 19 4 38-3 56-10 42-22 86-31 128 38 14 106 14 144 0-9-42-21-86-31-128-7-18-6-37-3-56l-14-6c-9 18-39 18-48 0Z"
        fill={fill}
        stroke={EDGE_STROKE}
        strokeWidth={compact ? 2.4 : 1.15}
        strokeLinejoin="round"
      />
      <path d="M84 108c20 4 52 4 72 0" stroke={CREASE_STROKE} strokeWidth={compact ? 2.2 : 1.2} fill="none" />
      <path d="M104 111 85 241m51-130 19 130" stroke={FOLD_SHADE} strokeWidth={compact ? 3 : 2.2} strokeLinecap="round" />
      {!compact && (
        <path d="M120 111v132M96 46c9 18 39 18 48 0m-86 184c35 12 89 12 124 0" stroke={STITCH_STROKE} strokeWidth="1" strokeLinecap="round" fill="none" />
      )}
    </g>
  )
}

function SkirtShape({ fill, compact }: ShapeProps) {
  return (
    <g>
      <path
        d="M84 54q36 4 72 0l32 178c-38 12-98 12-136 0Z"
        fill={fill}
        stroke={EDGE_STROKE}
        strokeWidth={compact ? 2.4 : 1.15}
        strokeLinejoin="round"
      />
      <path d="M82 68q38 4 76 0" stroke={CREASE_STROKE} strokeWidth={compact ? 2.2 : 1.3} fill="none" />
      <path d="M102 68 84 238m36-170v174m18-174 18 170" stroke={CREASE_STROKE} strokeWidth={compact ? 1.8 : 1.1} strokeLinecap="round" />
    </g>
  )
}

function SportShape({ fill, compact }: ShapeProps) {
  return (
    <g>
      <path d="M97 61q23-6 46 0l-4-11q-19 4-38 0Z" fill={INNER_CAVITY} />
      <path
        d="M97 60c-14 5-29 10-41 17-7 4-11 10-13 18l-11 87 23 4 14-73 5-2c3 37 2 74 1 109h90c-1-35-2-72 1-109l5 2 14 73 23-4-11-87c-2-8-6-14-13-18-12-7-27-12-41-17l-3-10q-20 5-40 0Z"
        fill={fill}
        stroke={EDGE_STROKE}
        strokeWidth={compact ? 2.4 : 1.15}
        strokeLinejoin="round"
      />
      <path d="M97 60q23 7 46 0m-23-7v54" stroke={CREASE_STROKE} strokeWidth={compact ? 2.3 : 1.4} strokeLinecap="round" fill="none" />
      <path d="M97 62q-14 23-23 49m69-49q14 23 23 49" stroke={CREASE_STROKE} strokeWidth={compact ? 2 : 1.2} strokeLinecap="round" fill="none" />
      {!compact && (
        <path d="M84 128q6 42 2 84m70-84q-6 42-2 84" stroke={STITCH_STROKE} strokeWidth="1" strokeLinecap="round" fill="none" />
      )}
    </g>
  )
}

function ShoeShape({ fill, compact }: ShapeProps) {
  return (
    <g>
      {/* Inner cushioned collar opening */}
      <path d="M52 112c14 14 34 15 51-2-4-7-14-9-38-5Z" fill={INNER_CAVITY} />
      {/* Sleek classic runner upper profile with almond toe */}
      <path
        d="M36 164c-2-12 0-34 8-53 14 14 34 16 54 1l10-14c12 16 28 29 48 37l32 8c18 4 27 12 25 22H36Z"
        fill={fill}
        stroke={EDGE_STROKE}
        strokeWidth={compact ? 2.4 : 1.15}
        strokeLinejoin="round"
      />
      {/* Sculpted tapered midsole & subtle toe spring */}
      <path
        d="M32 163h182c3 0 4 2 4 5-1 5-6 10-14 10H39c-5 0-9-3-9-8v-4c0-2 1-3 2-3Z"
        fill="var(--garment-sole)"
        stroke={EDGE_STROKE}
        strokeWidth={compact ? 2.2 : 1.1}
        strokeLinejoin="round"
      />
      {/* Heel counter & midfoot saddle panels */}
      <path d="M36 163c5-18 14-27 27-27l13 27Zm80-43c16 14 34 25 53 29l-12 14h-49Z" fill={FOLD_SHADE} />
      <path d="M111 103l15 9m-8-1 15 9m-8-1 15 9" stroke={CREASE_STROKE} strokeWidth={compact ? 2.1 : 1.4} strokeLinecap="round" />
      {!compact && (
        <path d="M32 174c54 2 118 2 178-1M165 135c-7 9-7 18-5 28" stroke={STITCH_STROKE} strokeWidth="1" strokeLinecap="round" fill="none" />
      )}
    </g>
  )
}

function BagShape({ fill, compact }: ShapeProps) {
  return (
    <g>
      <path d="M93 98c0-48 54-48 54 0" fill="none" stroke={INNER_CAVITY} strokeWidth={compact ? 6 : 4.5} strokeLinecap="round" />
      <path
        d="M64 98h112l12 122c0 7-4 11-11 11H63c-7 0-11-4-11-11Z"
        fill={fill}
        stroke={EDGE_STROKE}
        strokeWidth={compact ? 2.4 : 1.15}
        strokeLinejoin="round"
      />
      {/* Soft side gusset shadow wedge */}
      <path d="M168 98h8l12 122c0 7-4 11-11 11h-6Z" fill={FOLD_SHADE} />
      <path d="M87 120c0-60 66-60 66 0" fill="none" stroke={EDGE_STROKE} strokeWidth={compact ? 7.5 : 6} strokeLinecap="round" />
      <path d="M87 120c0-60 66-60 66 0" fill="none" stroke={fill} strokeWidth={compact ? 4.5 : 3.5} strokeLinecap="round" />
      <path d="M65 113h110" stroke={CREASE_STROKE} strokeWidth={compact ? 2 : 1.2} />
      {!compact && (
        <>
          <rect x="82" y="114" width="10" height="15" rx="2" fill={FOLD_SHADE} stroke={STITCH_STROKE} strokeWidth="1" />
          <rect x="148" y="114" width="10" height="15" rx="2" fill={FOLD_SHADE} stroke={STITCH_STROKE} strokeWidth="1" />
          <path d="M62 216h116" stroke={STITCH_STROKE} strokeWidth="1" />
          <path d="M159 122v32l5 4 5-4v-32Z" fill={INNER_CAVITY} opacity=".8" />
        </>
      )}
    </g>
  )
}

function renderKind(kind: SilhouetteKind, fill: string, compact: boolean): ReactNode {
  switch (kind) {
    case 'tee': return <TeeShape fill={fill} compact={compact} />
    case 'shirt': return <ShirtShape fill={fill} compact={compact} />
    case 'hoodie': return <HoodieShape fill={fill} compact={compact} />
    case 'knit': return <KnitShape fill={fill} compact={compact} />
    case 'thermal': return <ThermalShape fill={fill} compact={compact} />
    case 'shell': return <ShellShape fill={fill} compact={compact} />
    case 'puffer': return <PufferShape fill={fill} compact={compact} />
    case 'jacket': return <JacketShape fill={fill} compact={compact} />
    case 'coat': return <CoatShape fill={fill} compact={compact} />
    case 'jeans': return <JeansShape fill={fill} compact={compact} />
    case 'trousers': return <TrousersShape fill={fill} compact={compact} />
    case 'dress': return <DressShape fill={fill} compact={compact} />
    case 'skirt': return <SkirtShape fill={fill} compact={compact} />
    case 'sport': return <SportShape fill={fill} compact={compact} />
    case 'shoe': return <ShoeShape fill={fill} compact={compact} />
    case 'bag': return <BagShape fill={fill} compact={compact} />
  }
}

function isDarkHex(hex: string): boolean {
  if (!HEX_COLOR.test(hex)) return false
  const v = hex.length === 4 ? hex.slice(1).split('').map((c) => c + c).join('') : hex.slice(1)
  const r = Number.parseInt(v.slice(0, 2), 16)
  const g = Number.parseInt(v.slice(2, 4), 16)
  const b = Number.parseInt(v.slice(4, 6), 16)
  return 0.299 * r + 0.587 * g + 0.114 * b < 110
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
  const uid = useId().replace(/:/g, '')
  const bodyGradId = `wl-body-${uid}`
  const floorShadowId = `wl-floor-${uid}`
  const compact = variant === 'compact'
  const kind = resolveKind(category)
  const darkFabric = isDarkHex(color)

  const style = {
    '--garment-tint': HEX_COLOR.test(color) ? color : 'var(--series)',
  } as CSSProperties

  return (
    <div
      aria-hidden="true"
      style={style}
      className={cn(
        'grid size-full place-items-center',
        '[--studio-top:color-mix(in_srgb,var(--garment-tint)_8%,#F3F0E9)]',
        '[--studio-edge:color-mix(in_srgb,var(--garment-tint)_12%,#E5E0D6)]',
        '[--garment-hi:color-mix(in_srgb,var(--garment-tint)_84%,#FFFFFF)]',
        '[--garment-mid:color-mix(in_srgb,var(--garment-tint)_92%,#EFECE5)]',
        '[--garment-lo:color-mix(in_srgb,var(--garment-tint)_82%,#3A342C)]',
        '[--garment-cavity:color-mix(in_srgb,#1C1A17_26%,color-mix(in_srgb,var(--garment-tint)_52%,#EFECE5))]',
        '[--garment-fold:color-mix(in_srgb,#1C1A17_8%,transparent)]',
        '[--garment-sheen:color-mix(in_srgb,#FFFFFF_22%,transparent)]',
        '[--garment-sole:color-mix(in_srgb,#FFFFFF_84%,#E7E2D8)]',
        darkFabric
          ? '[--garment-edge:color-mix(in_srgb,#1C1A17_38%,transparent)] [--garment-crease:color-mix(in_srgb,#FFFFFF_25%,transparent)] [--garment-stitch:color-mix(in_srgb,#FFFFFF_16%,transparent)]'
          : '[--garment-edge:color-mix(in_srgb,#1C1A17_22%,transparent)] [--garment-crease:color-mix(in_srgb,#1C1A17_26%,transparent)] [--garment-stitch:color-mix(in_srgb,#1C1A17_17%,transparent)]',
        'dark:[--studio-top:color-mix(in_srgb,var(--garment-tint)_10%,#3A352F)]',
        'dark:[--studio-edge:color-mix(in_srgb,var(--garment-tint)_7%,#181614)]',
        'dark:[--garment-hi:color-mix(in_srgb,var(--garment-tint)_84%,#787168)]',
        'dark:[--garment-mid:color-mix(in_srgb,var(--garment-tint)_90%,#2D2924)]',
        'dark:[--garment-lo:color-mix(in_srgb,var(--garment-tint)_90%,#0B0A09)]',
        'dark:[--garment-cavity:color-mix(in_srgb,#000000_48%,color-mix(in_srgb,var(--garment-tint)_54%,#1A1815))]',
        'dark:[--garment-fold:color-mix(in_srgb,#000000_16%,transparent)]',
        'dark:[--garment-sheen:color-mix(in_srgb,#FFFFFF_12%,transparent)]',
        'dark:[--garment-sole:color-mix(in_srgb,var(--ink)_75%,#2A2622)]',
        darkFabric
          ? 'dark:[--garment-edge:color-mix(in_srgb,#F2EDE4_32%,transparent)] dark:[--garment-crease:color-mix(in_srgb,#F2EDE4_30%,transparent)] dark:[--garment-stitch:color-mix(in_srgb,#F2EDE4_20%,transparent)]'
          : 'dark:[--garment-edge:color-mix(in_srgb,#1C1A17_26%,transparent)] dark:[--garment-crease:color-mix(in_srgb,#1C1A17_28%,transparent)] dark:[--garment-stitch:color-mix(in_srgb,#1C1A17_18%,transparent)]',
        'bg-[radial-gradient(ellipse_92%_78%_at_50%_40%,var(--studio-top)_0%,var(--studio-edge)_100%)]',
      )}
    >
      <svg
        viewBox="0 0 240 280"
        fill="none"
        className={cn(compact ? 'size-[92%]' : 'max-h-[92%] w-[82%] max-w-60')}
      >
        <defs>
          <linearGradient id={bodyGradId} x1="15%" y1="12%" x2="88%" y2="92%">
            <stop offset="0%" style={{ stopColor: 'var(--garment-hi)' }} />
            <stop offset="56%" style={{ stopColor: 'var(--garment-mid)' }} />
            <stop offset="100%" style={{ stopColor: 'var(--garment-lo)' }} />
          </linearGradient>
          <radialGradient id={floorShadowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" style={{ stopColor: '#000000', stopOpacity: compact ? 0.16 : 0.13 }} />
            <stop offset="100%" style={{ stopColor: '#000000', stopOpacity: 0 }} />
          </radialGradient>
        </defs>

        {!compact && (
          <ellipse
            cx={120}
            cy={kind === 'shoe' ? 190 : kind === 'coat' || kind === 'jeans' || kind === 'trousers' || kind === 'dress' ? 255 : 244}
            rx={kind === 'shoe' ? 78 : 58}
            ry={8}
            fill={`url(#${floorShadowId})`}
          />
        )}

        {renderKind(kind, `url(#${bodyGradId})`, compact)}
      </svg>
    </div>
  )
}
