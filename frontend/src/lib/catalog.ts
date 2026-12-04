import { Activity, CloudSun, Footprints, Layers, Leaf, Scissors, Shirt, ShoppingBag, Snowflake, Sun, Wind } from 'lucide-react'
import type { CategoryGroup, GarmentSort, GarmentStatus, Season } from '@/types/api'

export const seasons = ['spring', 'summer', 'autumn', 'winter'] as const
export const seasonInfo = {
  spring: { name: '春季', short: '春', icon: Leaf, color: 'var(--spring)' },
  summer: { name: '夏季', short: '夏', icon: Sun, color: 'var(--summer)' },
  autumn: { name: '秋季', short: '秋', icon: Wind, color: 'var(--autumn)' },
  winter: { name: '冬季', short: '冬', icon: Snowflake, color: 'var(--winter)' },
} satisfies Record<Season, { name: string; short: string; icon: typeof Leaf; color: string }>

export const statusLabels: Record<GarmentStatus, string> = {
  active: '在穿', stored: '换季收纳', idle: '闲置', sold: '已售出', donated: '已送人', discarded: '已淘汰',
}
export const statuses = Object.keys(statusLabels) as GarmentStatus[]
// F20: disposal states get grouped semantics — "in use" vs "out of wardrobe" — so the
// six flat options stop reading as six parallel meanings.
export const statusGroups: { group: string; hint?: string; statuses: GarmentStatus[] }[] = [
  { group: '在用', hint: '计入在穿统计', statuses: ['active', 'stored', 'idle'] },
  { group: '退出衣橱', hint: '不再计入在穿；已售出会按售价扣减净投入', statuses: ['sold', 'donated', 'discarded'] },
]
export const sortLabels: Record<GarmentSort, string> = {
  purchase_date_desc: '最近购入', purchase_date_asc: '最早购入', price_desc: '购入价从高到低',
  price_asc: '购入价从低到高', wear_desc: '穿着次数最多', cpw_asc: '单次成本最低', updated_desc: '最近更新',
}
export const sorts = Object.keys(sortLabels) as GarmentSort[]
export const defaultSort: GarmentSort = 'purchase_date_desc'
export const groups: CategoryGroup[] = ['上装', '内搭', '外套', '下装', '连身', '运动', '鞋履', '配饰']
export const groupIcons = { 上装: Shirt, 内搭: Layers, 外套: CloudSun, 下装: Scissors, 连身: Shirt, 运动: Activity, 鞋履: Footprints, 配饰: ShoppingBag }
export const categoryIcons = {
  shirt: { label: '衣物', icon: Shirt },
  layers: { label: '叠穿', icon: Layers },
  scissors: { label: '剪裁', icon: Scissors },
  activity: { label: '运动', icon: Activity },
  footprints: { label: '鞋履', icon: Footprints },
  'shopping-bag': { label: '包袋', icon: ShoppingBag },
}
