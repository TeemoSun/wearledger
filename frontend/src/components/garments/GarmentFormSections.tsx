import { Check, Pipette } from 'lucide-react'
import { useEffect, useId, useState, type ComponentProps, type RefObject } from 'react'
import { ColorPickerDialog } from '@/components/ui/ColorPickerDialog'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { seasons, seasonInfo, statuses, statusLabels } from '@/lib/catalog'
import { cn } from '@/lib/cn'
import { HEX_COLOR } from '@/lib/format'
import type { Category, Garment, GarmentStatus, Season } from '@/types/api'
import { GarmentCategoryPicker } from './GarmentCategoryPicker'
import { GarmentImage } from './GarmentImage'
import { GarmentSilhouette } from './GarmentSilhouette'
import { ImagePicker } from './ImagePicker'

export const swatches = [
  { label: '墨黑', hex: '#29292e' }, { label: '白色', hex: '#faf9f5' },
  { label: '浅灰', hex: '#b6b6bb' }, { label: '米色', hex: '#d8c8af' },
  { label: '棕色', hex: '#855e4e' }, { label: '藏蓝', hex: '#343f5c' },
  { label: '靛青', hex: '#5d709a' }, { label: '橄榄绿', hex: '#6d795d' },
  { label: '酒红', hex: '#8d4754' }, { label: '赤陶', hex: '#9a4e31' },
  { label: '墨绿', hex: '#28664f' },
]

export const extendedAttributes = [
  { key: 'brand', label: '品牌' },
  { key: 'size', label: '尺码' },
  { key: 'material', label: '材质' },
  { key: 'storage_location', label: '存放位置' },
  { key: 'purchase_channel', label: '购入渠道' },
] as const

export type ExtendedAttrKey = (typeof extendedAttributes)[number]['key'] | 'care_notes' | 'notes'
export type ExtendedAttrs = Record<ExtendedAttrKey, string>

export const WIZARD_STEPS = [
  { key: 'basics', title: '基本信息' },
  { key: 'purchase', title: '购入台账' },
  { key: 'details', title: '外观细节' },
] as const

const dateControlClass = 'max-sm:px-2 max-[359px]:px-1 max-[359px]:text-sm'

export function normalizeColorHex(value: string) {
  const hex = value.trim().toLowerCase()
  if (!HEX_COLOR.test(hex)) return ''
  return hex.length === 4 ? hex.replace(/([\da-f])/g, '$1$1') : hex
}

export function findSwatch(hex: string) {
  return swatches.find((swatch) => swatch.hex === hex)
}

export function FieldError({ id, invalid, field }: {
  id: string
  invalid?: { field: string; message: string }
  field: string
}) {
  if (invalid?.field !== field) return null
  return <p id={id} className="mt-1.5 text-xs text-danger" role="alert">{invalid.message}</p>
}

export function controlErrorProps(errorId: string, invalid: { field: string; message: string } | undefined, field: string) {
  const isInvalid = invalid?.field === field
  return { 'aria-invalid': isInvalid, 'aria-describedby': isInvalid ? errorId : undefined }
}

function PriceInput({ currency, 'aria-describedby': describedBy, ...props }: ComponentProps<typeof Input> & { currency: string }) {
  const currencyId = useId()
  const prefixWidth = `min(38%, calc(0.75rem + ${[...currency].length}em))`
  return (
    <div className="relative">
      <span id={currencyId} className="pointer-events-none absolute inset-y-0 left-3 grid content-center overflow-hidden text-sm text-dim"
        style={{ maxWidth: `calc(${prefixWidth} - 1rem)` }}><span className="truncate">{currency}</span></span>
      <Input type="number" min="0" step="any" inputMode="decimal" style={{ paddingInlineStart: prefixWidth }}
        aria-describedby={describedBy ? `${currencyId} ${describedBy}` : currencyId} {...props} />
    </div>
  )
}

export function WizardStepper({ step, maxVisited, onSelectStep, disabled }: {
  step: number
  maxVisited: number
  onSelectStep: (target: number) => void
  disabled?: boolean
}) {
  return (
    <nav aria-label="添加步骤" className="sticky top-0 z-10 border-b border-line bg-panel">
      <div className="bg-rail/45 px-4 py-2 sm:px-6">
        <ol className="grid grid-cols-3 gap-1.5 sm:gap-2">
          {WIZARD_STEPS.map((item, index) => {
            const active = index === step
            const completed = index < step
            const reachable = !disabled && (index <= maxVisited || index === step + 1)
            return (
              <li key={item.key} className="min-w-0">
                <button
                  type="button"
                  disabled={!reachable}
                  aria-current={active ? 'step' : undefined}
                  onClick={() => onSelectStep(index)}
                  className={cn(
                    'touch-target flex w-full items-center justify-center rounded-lg border px-2.5 py-1.5 text-xs transition-colors sm:py-2 sm:text-sm',
                    active && 'border-accent/45 bg-panel font-semibold text-ink shadow-panel',
                    completed && 'border-transparent bg-mark/65 font-medium text-accent hover:bg-mark',
                    !active && !completed && 'border-transparent font-medium text-dim',
                    reachable && !active && !completed && 'hover:bg-subtle hover:text-ink',
                    !reachable && 'cursor-not-allowed opacity-55',
                  )}
                >
                  <span className="truncate">{item.title}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>
    </nav>
  )
}

export function BasicsFields({
  id,
  errorId,
  invalid,
  busy,
  garment,
  categories,
  selectedCategory,
  categoryTrigger,
  firstSeason,
  name,
  onNameChange,
  onSelectCategory,
  status,
  onStatusChange,
  showStatusInline,
  selectedSeasons,
  onToggleSeason,
  onSelectAllSeasons,
  file,
  onFileChange,
  hex,
}: {
  id: string
  errorId: string
  invalid?: { field: string; message: string }
  busy: boolean
  garment?: Garment
  categories: Category[]
  selectedCategory?: Category
  categoryTrigger: RefObject<HTMLButtonElement | null>
  firstSeason: RefObject<HTMLButtonElement | null>
  name: string
  onNameChange: (value: string) => void
  onSelectCategory: (category: Category) => void
  status: GarmentStatus
  onStatusChange: (status: GarmentStatus) => void
  showStatusInline: boolean
  selectedSeasons: Season[]
  onToggleSeason: (season: Season) => void
  onSelectAllSeasons: () => void
  file: File | null
  onFileChange: (file: File | null) => void
  hex: string
}) {
  return (
    <div className="space-y-3.5">
      <ImagePicker
        file={file}
        onChange={onFileChange}
        disabled={busy}
        previewSize="large"
        existingPreview={garment && (garment.image_url || garment.thumb_url)
          && <GarmentImage garment={garment} category={selectedCategory} variant="contain" decorative className="size-full" />}
        placeholderPreview={<GarmentSilhouette category={selectedCategory} color={hex} variant="contain" />}
        aside={
          <div>
            <label className="form-label" htmlFor={id + '-name'}>衣物名称 <span aria-hidden="true" className="text-danger">*</span></label>
            <Input
              id={id + '-name'}
              name="name"
              value={name}
              onChange={(event) => onNameChange(event.target.value)}
              placeholder="例如：米色防风风衣"
              required
              {...controlErrorProps(errorId, invalid, 'name')}
            />
            <FieldError id={errorId} invalid={invalid} field="name" />
          </div>
        }
      />

      <div className={cn('grid gap-3', showStatusInline ? 'grid-cols-2' : 'grid-cols-1')}>
        <div className="min-w-0">
          <label className="form-label" htmlFor={id + '-category'}>品类 <span aria-hidden="true" className="text-danger">*</span></label>
          <GarmentCategoryPicker
            ref={categoryTrigger}
            id={id + '-category'}
            selected={selectedCategory}
            onSelect={onSelectCategory}
            categories={categories}
            disabled={busy || categories.length === 0}
            invalid={invalid?.field === 'category'}
            describedBy={invalid?.field === 'category' ? errorId : undefined}
          />
          <FieldError id={errorId} invalid={invalid} field="category" />
        </div>
        {showStatusInline && (
          <div className="min-w-0">
            <label className="form-label" htmlFor={id + '-status'}>状态 <span aria-hidden="true" className="text-danger">*</span></label>
            <Select
              id={id + '-status'}
              label="状态"
              value={status}
              onChange={(value) => onStatusChange(value as GarmentStatus)}
              required
              options={statuses.map((value) => ({ value, label: statusLabels[value] }))}
              disabled={busy}
            />
          </div>
        )}
      </div>

      <fieldset aria-labelledby={id + '-season-label'} className="min-w-0" {...controlErrorProps(errorId, invalid, 'season')}>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span id={id + '-season-label'} className="text-sm font-medium text-ink">适穿季节 <span aria-hidden="true" className="text-danger">*</span></span>
          <button
            type="button"
            aria-pressed={selectedSeasons.length === seasons.length}
            onClick={onSelectAllSeasons}
            className="relative min-h-7 rounded-full px-2 py-0.5 text-xs font-medium text-dim transition-colors after:absolute after:-inset-y-2 after:inset-x-0 hover:bg-subtle hover:text-ink aria-pressed:bg-mark aria-pressed:text-accent"
          >
            四季通用
          </button>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {seasons.map((season, index) => {
            const { icon: Icon, short } = seasonInfo[season]
            return (
              <button
                type="button"
                key={season}
                ref={index === 0 ? firstSeason : undefined}
                {...(index === 0 ? controlErrorProps(errorId, invalid, 'season') : {})}
                aria-pressed={selectedSeasons.includes(season)}
                onClick={() => onToggleSeason(season)}
                className="choice touch-target border border-line bg-panel px-1.5 aria-pressed:border-accent/40 aria-pressed:bg-mark"
              >
                <Icon size={14} className="shrink-0" aria-hidden="true" />{short}
              </button>
            )
          })}
        </div>
        <FieldError id={errorId} invalid={invalid} field="season" />
      </fieldset>
    </div>
  )
}

export function PurchaseFields({
  id,
  errorId,
  invalid,
  busy,
  isEdit,
  currency,
  purchaseDate,
  onPurchaseDateChange,
  purchasePrice,
  onPurchasePriceChange,
  wearCount,
  onWearCountChange,
  status,
  onStatusChange,
  showStatusField,
  soldDate,
  onSoldDateChange,
  soldPrice,
  onSoldPriceChange,
}: {
  id: string
  errorId: string
  invalid?: { field: string; message: string }
  busy: boolean
  isEdit: boolean
  currency: string
  purchaseDate: string
  onPurchaseDateChange: (value: string) => void
  purchasePrice: string
  onPurchasePriceChange: (value: string) => void
  wearCount: string
  onWearCountChange: (value: string) => void
  status: GarmentStatus
  onStatusChange: (status: GarmentStatus) => void
  showStatusField: boolean
  soldDate: string
  onSoldDateChange: (value: string) => void
  soldPrice: string
  onSoldPriceChange: (value: string) => void
}) {
  return (
    <div className="grid grid-cols-1 gap-3 min-[320px]:grid-cols-2">
      <div className="min-w-0">
        <label className="form-label" htmlFor={id + '-purchase_price'}>购入金额 <span aria-hidden="true" className="text-danger">*</span></label>
        <PriceInput
          id={id + '-purchase_price'}
          name="purchase_price"
          currency={currency}
          value={purchasePrice}
          onChange={(event) => onPurchasePriceChange(event.target.value)}
          required
          {...controlErrorProps(errorId, invalid, 'purchase_price')}
        />
        <FieldError id={errorId} invalid={invalid} field="purchase_price" />
      </div>
      <div className="min-w-0">
        <label className="form-label" htmlFor={id + '-purchase_date'}>购入日期 <span aria-hidden="true" className="text-danger">*</span></label>
        <Input
          id={id + '-purchase_date'}
          name="purchase_date"
          type="date"
          value={purchaseDate}
          onChange={(event) => onPurchaseDateChange(event.target.value)}
          className={dateControlClass}
          min="0001-01-01"
          max="9999-12-31"
          required
          {...controlErrorProps(errorId, invalid, 'purchase_date')}
        />
        <FieldError id={errorId} invalid={invalid} field="purchase_date" />
      </div>
      <div className="min-w-0">
        <label className="form-label" htmlFor={id + '-wear_count'}>{isEdit ? '校准穿着次数' : '初始穿着次数'} <span aria-hidden="true" className="text-danger">*</span></label>
        <div className="relative">
          <Input
            id={id + '-wear_count'}
            name="wear_count"
            type="number"
            min="0"
            max={Number.MAX_SAFE_INTEGER}
            step="1"
            inputMode="numeric"
            value={wearCount}
            onChange={(event) => onWearCountChange(event.target.value)}
            className="pr-8"
            required
            {...controlErrorProps(errorId, invalid, 'wear_count')}
          />
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 grid content-center text-sm text-dim">次</span>
        </div>
        <FieldError id={errorId} invalid={invalid} field="wear_count" />
      </div>
      {showStatusField && (
        <div className="min-w-0">
          <label className="form-label" htmlFor={id + '-status'}>当前状态 <span aria-hidden="true" className="text-danger">*</span></label>
          <Select
            id={id + '-status'}
            label="当前状态"
            value={status}
            onChange={(value) => onStatusChange(value as GarmentStatus)}
            required
            options={statuses.map((value) => ({ value, label: statusLabels[value] }))}
            disabled={busy}
          />
        </div>
      )}
      {status === 'sold' && (
        <>
          <div className="col-start-1 min-w-0">
            <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-1">
              <label className="text-sm font-medium text-ink" htmlFor={id + '-sold_date'}>售出日期</label>
              <span id={id + '-sold-hint'} className="text-xs text-dim">留空今天</span>
            </div>
            <Input
              id={id + '-sold_date'}
              name="sold_date"
              type="date"
              min="0001-01-01"
              max="9999-12-31"
              className={dateControlClass}
              value={soldDate}
              onChange={(event) => onSoldDateChange(event.target.value)}
              {...controlErrorProps(errorId, invalid, 'sold_date')}
              aria-describedby={invalid?.field === 'sold_date' ? id + '-sold-hint ' + errorId : id + '-sold-hint'}
            />
            <FieldError id={errorId} invalid={invalid} field="sold_date" />
          </div>
          <div className="min-w-0 min-[320px]:col-start-2">
            <label className="form-label" htmlFor={id + '-sold_price'}>售出金额</label>
            <PriceInput
              id={id + '-sold_price'}
              name="sold_price"
              currency={currency}
              value={soldPrice}
              onChange={(event) => onSoldPriceChange(event.target.value)}
              {...controlErrorProps(errorId, invalid, 'sold_price')}
            />
            <FieldError id={errorId} invalid={invalid} field="sold_price" />
          </div>
        </>
      )}
    </div>
  )
}

export function WizardPreviewStrip({ name, category, file, hex, colorName }: {
  name: string
  category?: Category
  file: File | null
  hex: string
  colorName: string
}) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!file) { setUrl(undefined); return }
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])

  return (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-canvas/80 p-2.5">
      <div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-panel ring-1 ring-line">
        {url
          ? <img src={url} alt="" className="size-full object-cover" />
          : <GarmentSilhouette category={category} color={hex} variant="contain" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">{name.trim() || '未命名衣物'}</p>
        <p className="mt-0.5 truncate text-xs text-dim">
          {category?.name ?? '未选品类'}
          {' · '}
          {colorName.trim() ? colorName.trim() : (file ? '已上传照片' : '选色可预览剪影')}
        </p>
      </div>
    </div>
  )
}

export function ExtendedFields({
  id,
  errorId,
  invalid,
  hex,
  customHex,
  customSelected,
  colorName,
  onSelectSwatch,
  onChangeColorName,
  onChangeCustomColor,
  attrs,
  onAttrChange,
}: {
  id: string
  errorId: string
  invalid?: { field: string; message: string }
  hex: string
  customHex: string
  customSelected: boolean
  colorName: string
  onSelectSwatch: (hex: string, label: string) => void
  onChangeColorName: (value: string) => void
  onChangeCustomColor: (value: string, fromPicker?: boolean) => void
  attrs: ExtendedAttrs
  onAttrChange: (key: ExtendedAttrKey, value: string) => void
}) {
  const [colorPickerOpen, setColorPickerOpen] = useState(false)
  const selectedHex = normalizeColorHex(hex)
  const selectedSwatch = customSelected ? undefined : findSwatch(selectedHex)

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="col-span-2">
        <p className="form-label" id={id + '-swatches'}>常用颜色</p>
        <div role="group" aria-labelledby={id + '-swatches'} className="grid grid-cols-6 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-1">
          {swatches.map(({ label, hex: value }) => (
            <button
              key={value}
              type="button"
              aria-label={label}
              title={label}
              aria-pressed={selectedSwatch?.hex === value}
              onClick={() => onSelectSwatch(value, label)}
              className="touch-square grid size-10 place-items-center justify-self-center rounded-lg border border-transparent hover:bg-rail aria-pressed:border-accent/45 aria-pressed:bg-mark sm:size-9"
            >
              <span className="grid size-6 place-items-center rounded-full border border-control/75 sm:size-5" style={{ backgroundColor: value }}>
                {selectedSwatch?.hex === value && <Check size={14} aria-hidden="true" className="rounded-full bg-panel text-ink" />}
              </span>
            </button>
          ))}
          {/* 移动端：第二行色板右侧的图标入口；桌面端行尾完整按钮 */}
          <button
            type="button"
            aria-label="自定义颜色"
            aria-haspopup="dialog"
            aria-expanded={colorPickerOpen}
            aria-pressed={customSelected}
            onClick={() => setColorPickerOpen(true)}
            className="touch-square relative grid size-10 place-items-center justify-self-center rounded-lg border border-transparent hover:bg-rail aria-pressed:border-accent/45 aria-pressed:bg-mark sm:hidden sm:size-9"
          >
            {customHex ? (
              <>
                <span className="grid size-6 place-items-center rounded-full border border-control/75 sm:size-5" style={{ backgroundColor: customHex }}>
                  {customSelected && <Check size={14} aria-hidden="true" className="rounded-full bg-panel text-ink" />}
                </span>
                {/* 有自定义色预览时，用吸管角标标识取色器入口。 */}
                <span aria-hidden="true"
                  className="absolute -right-0.5 -top-0.5 grid size-4 place-items-center rounded-full border border-line bg-panel text-ink/60">
                  <Pipette size={10} />
                </span>
              </>
            ) : <Pipette size={18} aria-hidden="true" className="text-dim sm:hidden" />}
          </button>
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={colorPickerOpen}
            aria-pressed={customSelected}
            onClick={() => setColorPickerOpen(true)}
            className={cn(
              'ml-auto hidden min-h-11 cursor-pointer items-center gap-2 rounded-lg border bg-panel px-3 text-sm font-medium transition-colors hover:border-control/70 sm:inline-flex',
              customSelected ? 'border-accent/45 bg-mark' : 'border-line',
            )}
          >
            {customHex
              ? <span aria-hidden="true" className="size-5 rounded-full border border-control/75" style={{ backgroundColor: customHex }} />
              : <Pipette size={16} aria-hidden="true" className="text-dim" />}
            自定义颜色
          </button>
        </div>
        {colorPickerOpen && (
          <ColorPickerDialog
            color={customHex || selectedHex || '#5d709a'}
            onClose={() => setColorPickerOpen(false)}
            onSelect={(next) => {
              setColorPickerOpen(false)
              if (next !== selectedHex || (customHex && !customSelected)) onChangeCustomColor(next, true)
            }}
          />
        )}
      </div>

      <div>
        <label className="form-label" htmlFor={id + '-color'}>颜色名称</label>
        <Input id={id + '-color'} name="color" value={colorName} onChange={(event) => onChangeColorName(event.target.value)} />
      </div>
      <div>
        <label className="form-label" htmlFor={id + '-hex'}>十六进制色值</label>
        <Input
          id={id + '-hex'}
          name="color_hex"
          spellCheck={false}
          placeholder="#5D709A"
          value={hex}
          {...controlErrorProps(errorId, invalid, 'color_hex')}
          onChange={(event) => onChangeCustomColor(event.target.value)}
        />
        <FieldError id={errorId} invalid={invalid} field="color_hex" />
      </div>

      {extendedAttributes.map(({ key, label }) => (
        <div key={key}>
          <label className="form-label" htmlFor={id + '-' + key}>{label}</label>
          <Input id={id + '-' + key} name={key} value={attrs[key]} onChange={(event) => onAttrChange(key, event.target.value)} />
        </div>
      ))}

      <div className="col-span-2 grid gap-3 sm:grid-cols-2">
        <div>
          <label className="form-label" htmlFor={id + '-care'}>护理说明</label>
          <Textarea id={id + '-care'} name="care_notes" value={attrs.care_notes} onChange={(event) => onAttrChange('care_notes', event.target.value)} />
        </div>
        <div>
          <label className="form-label" htmlFor={id + '-notes'}>备注</label>
          <Textarea id={id + '-notes'} name="notes" value={attrs.notes} onChange={(event) => onAttrChange('notes', event.target.value)} />
        </div>
      </div>
    </div>
  )
}
