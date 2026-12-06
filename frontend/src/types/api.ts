export type Season = 'spring' | 'summer' | 'autumn' | 'winter'
export type GarmentStatus = 'active' | 'stored' | 'idle' | 'sold' | 'donated' | 'discarded'
export type ViewMode = 'gallery' | 'table'
export type CategoryGroup = '上装' | '内搭' | '外套' | '下装' | '连身' | '运动' | '鞋履' | '配饰'
export type GarmentSort = 'purchase_date_desc' | 'purchase_date_asc' | 'price_desc' | 'price_asc' | 'updated_desc'

export interface User {
  id: number
  username: string
}

export interface AuthResponse {
  user: User
  csrfToken: string
  today: string
}

export interface ApiProblem {
  error: string
}

export interface PreferencesInput {
  default_view: ViewMode
  currency_symbol: string
}

export interface Preferences extends PreferencesInput {
  time_zone: string
  today: string
  updated_at: number
}

export interface CategoryInput {
  name: string
  group_name: CategoryGroup
  icon: string
  sort_order: number
}

export interface Breakdown {
  count: number
  total_price: number
}

export interface Category extends CategoryInput, Breakdown {
  id: number
  is_builtin: boolean
  created_at: number
  updated_at: number
}

export interface GarmentFields {
  name: string
  category_id: number
  seasons: Season[]
  purchase_date: string
  purchase_price: number
  purchase_price_unknown?: boolean
  status: GarmentStatus
  sold_date: string | null
  sold_price: number | null
  brand: string
  size: string
  color: string
  color_hex: string
  material: string
  storage_location: string
  purchase_channel: string
  care_notes: string
  notes: string
}

export interface GarmentInput extends GarmentFields {
  version?: number
}

export interface GarmentRecord extends GarmentFields {
  id: number
  version: number
  image_path: string
  thumb_path: string
  created_at: number
  updated_at: number
}

export interface Metrics {
  net_cost: number
  holding_days: number
  daily_cost: number
}

export interface Garment extends GarmentRecord, Metrics {
  image_url: string
  thumb_url: string
}

export interface GarmentDetail extends Garment {}

export interface GarmentPage {
  items: Garment[]
  total: number
  page: number
  page_size: number
}

export interface BatchStatusInput {
  expected_sales?: Pick<Garment, 'id' | 'sold_date' | 'sold_price'>[]
  ids: number[]
  status: GarmentStatus
  sold_date?: string | null
  sold_price?: number | null
}

export interface BatchStatusResponse {
  updated: number
}

export interface Summary {
  total_count: number
  active_count: number
  total_price: number
  total_net_cost: number
}

export interface SeasonStats extends Breakdown { season: Season }
export interface StatusStats extends Breakdown { status: GarmentStatus }
export interface MonthlySpend extends Breakdown { month: string }
export interface YearlySpend extends Breakdown { year: number }

export interface CategoryStats extends Breakdown {
  category_id: number
  name: string
  group_name: CategoryGroup
  average_price: number
}

export interface OverviewStats {
  summary: Summary
  seasons: SeasonStats[]
  categories: CategoryStats[]
  statuses: StatusStats[]
  monthly_spend: MonthlySpend[]
  yearly_spend: YearlySpend[]
}

export interface ExportSnapshot {
  categories: Category[]
  garments: GarmentRecord[]
  preferences: PreferencesInput & Pick<Preferences, 'updated_at'>
}
