import { Check, ChevronDown, Pipette, Save } from 'lucide-react'
import { useId, useRef, useState, type ComponentProps, type FormEvent } from 'react'
import { ApiError, errorMessage } from '@/api/client'
import { saveGarment, uploadGarmentImage } from '@/api/garments'
import { Button } from '@/components/ui/Button'
import { ColorPickerDialog } from '@/components/ui/ColorPickerDialog'
import { Dialog } from '@/components/ui/Dialog'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { seasons, seasonInfo, statuses, statusLabels } from '@/lib/catalog'
import { cn } from '@/lib/cn'
import { HEX_COLOR, today } from '@/lib/format'
import type { DraftState } from '@/lib/useUnsavedChanges'
import { useAuthStore } from '@/stores/useAuthStore'
import { usePrefsStore } from '@/stores/usePrefsStore'
import { toast } from '@/stores/useToastStore'
import type { Category, Garment, GarmentInput, GarmentStatus, Season } from '@/types/api'
import { GarmentCategoryPicker } from './GarmentCategoryPicker'
import { GarmentImage } from './GarmentImage'
import { GarmentSilhouette } from './GarmentSilhouette'
import { ImagePicker } from './ImagePicker'
import { chineseColorName } from '@/utils/colorName'

const swatches = [
  { label: '墨黑', hex: '#29292e' }, { label: '白色', hex: '#faf9f5' },
  { label: '浅灰', hex: '#b6b6bb' }, { label: '米色', hex: '#d8c8af' },
  { label: '棕色', hex: '#855e4e' }, { label: '藏蓝', hex: '#343f5c' },
  { label: '靛青', hex: '#5d709a' }, { label: '橄榄绿', hex: '#6d795d' },
  { label: '酒红', hex: '#8d4754' }, { label: '赤陶', hex: '#9a4e31' },
  { label: '墨绿', hex: '#28664f' },
]

const attributes = [
  { key: 'brand', label: '品牌' }, { key: 'size', label: '尺码' },
  { key: 'material', label: '材质' }, { key: 'storage_location', label: '存放位置' },
  { key: 'purchase_channel', label: '购入渠道' },
] as const

const dateControlClass = 'max-sm:px-2 max-[359px]:px-1 max-[359px]:text-sm'

function normalizeColorHex(value: string) {
  const hex = value.trim().toLowerCase()
  if (!HEX_COLOR.test(hex)) return ''
  return hex.length === 4 ? hex.replace(/([\da-f])/g, '$1$1') : hex
}

function findSwatch(hex: string) {
  return swatches.find((swatch) => swatch.hex === hex)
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

interface GarmentFormProps {
  garment?: Garment
  categories: Category[]
  draft: DraftState
  onClose: () => void
  onChanged: (categoriesChanged: boolean) => void
  onSaved: (garment: Garment) => void
}

export function GarmentFormDialog({ garment, categories, draft, onClose, onChanged, onSaved }: GarmentFormProps) {
  const id = useId()
  const [categoryId, setCategoryId] = useState(garment ? String(garment.category_id) : '')
  const [status, setStatus] = useState<GarmentStatus>(garment?.status ?? 'active')
  const [selectedSeasons, setSelectedSeasons] = useState<Season[]>(garment?.seasons ?? [])
  const [file, setFile] = useState<File | null>(null)
  const [colorName, setColorName] = useState(() => {
    const value = garment?.color ?? ''
    const swatch = findSwatch(normalizeColorHex(garment?.color_hex ?? ''))
    return { value, automatic: swatch?.label === value }
  })
  const [{ hex, customHex, customSelected }, setColorSelection] = useState(() => {
    const hex = garment?.color_hex ?? ''
    const selectedHex = normalizeColorHex(hex)
    const customHex = findSwatch(selectedHex) ? '' : selectedHex
    return { hex, customHex, customSelected: !!customHex }
  })
  const [colorPickerOpen, setColorPickerOpen] = useState(false)
  const [saved, setSaved] = useState<Garment>()
  const [fieldDirty, setFieldDirty] = useState(false)
  const { busy } = draft
  const timeZone = usePrefsStore((state) => state.preferences?.time_zone ?? 'Asia/Shanghai')
  const currency = usePrefsStore((state) => state.preferences?.currency_symbol ?? '¥')
  const preferencesToday = usePrefsStore((state) => state.preferences?.today)
  const authToday = useAuthStore((state) => state.today)
  const serverToday = preferencesToday || authToday
  const [editedPurchaseDate, setEditedPurchaseDate] = useState<string>()
  const purchaseDate = editedPurchaseDate ?? saved?.purchase_date ?? garment?.purchase_date ?? (serverToday || today(timeZone))
  const extendedKeys = ['color', 'color_hex', 'care_notes', 'notes', ...attributes.map(({ key }) => key)] as const
  const [expanded, setExpanded] = useState(() => extendedKeys.some((key) => garment?.[key]?.trim()))
  const [error, setError] = useState('')
  const [invalid, setInvalid] = useState<{ field: string; message: string }>()
  const errorId = id + '-field-error'
  const formId = id + '-form'
  const countBaseline = useRef(garment?.wear_count ?? 0)
  const colorNameLookup = useRef<Promise<string> | undefined>(undefined)
  const categoryTrigger = useRef<HTMLButtonElement>(null)
  const firstSeason = useRef<HTMLButtonElement>(null)
  const selectedCategory = categories.find((category) => String(category.id) === categoryId)
  const selectedHex = normalizeColorHex(hex)
  const selectedSwatch = customSelected ? undefined : findSwatch(selectedHex)

  function fieldChanged() {
    setFieldDirty(true)
    draft.update({ dirty: true })
  }

  function changeColorHex(next: string, nextCustomHex = '') {
    setColorSelection((current) => ({
      hex: next,
      customHex: nextCustomHex || current.customHex,
      customSelected: !!nextCustomHex,
    }))
    fieldChanged()
    if (invalid?.field === 'color_hex') setInvalid(undefined)
  }

  function selectSwatch(value: string, label: string) {
    colorNameLookup.current = undefined
    setColorName({ value: label, automatic: true })
    changeColorHex(value)
  }

  function changeColorName(value: string) {
    colorNameLookup.current = undefined
    setColorName({ value, automatic: false })
  }

  function changeCustomColor(next: string, fromPicker = false) {
    const value = normalizeColorHex(next)
    const isCustom = fromPicker || !findSwatch(value) || (customSelected && value === selectedHex)
    changeColorHex(next, isCustom ? value : '')
    if (value === selectedHex) return

    colorNameLookup.current = undefined
    setColorName((current) => current.automatic && current.value ? { value: '', automatic: true } : current)
    if (!value || (colorName.value && !colorName.automatic)) return

    const lookup = chineseColorName(value).catch(() => '')
    colorNameLookup.current = lookup
    void lookup.then((name) => {
      // 重新选色或手动改名后，只接受当前仍有效的取名结果。
      if (colorNameLookup.current === lookup && name) setColorName({ value: name, automatic: true })
    })
  }

  function changeFile(next: File | null) {
    setFile(next)
    draft.update({ dirty: fieldDirty || next !== null })
  }

  function toggleSeason(season: Season) {
    fieldChanged()
    if (invalid?.field === 'season') setInvalid(undefined)
    setSelectedSeasons((current) => current.includes(season)
      ? current.filter((item) => item !== season) : [...current, season])
  }

  function fieldError(field: string) {
    return invalid?.field === field ? <p id={errorId} className="mt-1.5 text-xs text-danger" role="alert">{invalid.message}</p> : null
  }

  function controlError(field: string) {
    return { 'aria-invalid': invalid?.field === field, 'aria-describedby': invalid?.field === field ? errorId : undefined }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const values = new FormData(form)
    const text = (key: string) => String(values.get(key) ?? '').trim()
    const inputFor = (name: string) => form.elements.namedItem(name) as HTMLInputElement
    const invalidInput = Object.entries({
      purchase_date: '请选择有效的购入日期。',
      purchase_price: '请输入大于或等于零的购入金额。',
      wear_count: '请输入大于或等于零的整数次数。',
      sold_date: '请选择有效的售出日期。',
      sold_price: '请输入大于或等于零的售出金额。',
    }).map(([field, message]) => ({ field, message, control: inputFor(field) }))
      .find(({ control }) => !control.validity.valid)
    const issue = !text('name') ? { field: 'name', message: '请填写衣物名称。', control: inputFor('name') }
      : !categoryId ? { field: 'category', message: '请选择衣物品类。', control: categoryTrigger.current }
      : invalidInput ? invalidInput
      : !selectedSeasons.length ? { field: 'season', message: '请至少选择一个适穿季节。', control: firstSeason.current }
      : hex.trim() && !HEX_COLOR.test(hex.trim()) && hex !== garment?.color_hex
        ? { field: 'color_hex', message: '请输入 #RGB 或 #RRGGBB 格式的色值。', control: inputFor('color_hex') }
        : undefined
    if (issue) {
      if (issue.field === 'color_hex') setExpanded(true)
      setInvalid({ field: issue.field, message: issue.message })
      requestAnimationFrame(() => issue.control?.focus())
      return
    }

    const rawCount = Number(text('wear_count'))
    const input: GarmentInput = {
      name: text('name'), category_id: Number(categoryId), seasons: selectedSeasons, status,
      purchase_date: text('purchase_date'), purchase_price: Number(text('purchase_price')),
      sold_date: status === 'sold' ? text('sold_date') || null : null,
      sold_price: status === 'sold' && text('sold_price') ? Number(text('sold_price')) : null,
      brand: text('brand'), size: text('size'), color: colorName.value.trim(), color_hex: hex.trim(),
      material: text('material'), storage_location: text('storage_location'),
      purchase_channel: text('purchase_channel'), care_notes: text('care_notes'), notes: text('notes'),
      // Omit an untouched count so an independent wear entry is preserved.
      wear_count: rawCount === countBaseline.current ? undefined : rawCount,
      version: (saved ?? garment)?.version,
    }
    const lookup = colorNameLookup.current
    setInvalid(undefined)
    draft.update({ busy: true })
    setError('')
    let result = saved
    let uploading = false
    try {
      if (!result || fieldDirty) {
        if (lookup) input.color = (await lookup).trim()
        result = await saveGarment(input, saved?.id ?? garment?.id)
        setSaved(result)
        countBaseline.current = rawCount
        setFieldDirty(false)
        draft.update({ dirty: file !== null })
        const previous = saved ?? garment
        onChanged(!previous || previous.category_id !== input.category_id || previous.purchase_price !== input.purchase_price)
      }
      if (file) {
        uploading = true
        result = await uploadGarmentImage(result.id, file)
      }
      toast(garment ? '衣物已更新' : '衣物已添加')
      onSaved(result)
    } catch (error) {
      setError(uploading ? `衣物资料已保存，图片上传失败。\n${errorMessage(error)}` : errorMessage(error))
      if (!uploading && error instanceof ApiError && error.status === 409) onChanged(true)
    } finally {
      draft.update({ busy: false })
    }
  }

  return (
    <Dialog title={garment ? '编辑衣物' : '添加衣物'} size="large" onClose={onClose} busy={busy} footer={
      <div className="space-y-2">
        {invalid && <p className="text-sm text-danger">请检查表单中标记的字段。</p>}
        {error && <p role="alert" className="rounded-lg bg-danger-bg p-2.5 text-sm whitespace-pre-line text-danger">{error}</p>}
        <div className="grid grid-cols-2 gap-2.5 sm:flex sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>取消</Button>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            {!busy && <Save size={16} aria-hidden="true" />}{busy ? '保存中…' : saved && file && !fieldDirty ? '重试上传' : '保存衣物'}
          </Button>
        </div>
      </div>
    }>
      <form id={formId} noValidate onSubmit={(event) => void submit(event)} onChange={(event) => {
        if (event.target instanceof HTMLInputElement && event.target.type === 'file') return
        fieldChanged()
        if (event.target instanceof HTMLInputElement && invalid?.field === event.target.name) setInvalid(undefined)
      }}>
        <fieldset disabled={busy} className="min-w-0 space-y-4 px-4 py-4 sm:space-y-5 sm:px-6 sm:py-5">
          <section aria-labelledby={id + '-basics'} className="space-y-3.5">
            <h3 id={id + '-basics'} className="sr-only">基本信息</h3>
            <ImagePicker file={file} onChange={changeFile} disabled={busy} previewSize="large"
              existingPreview={garment && (garment.image_url || garment.thumb_url) && <GarmentImage garment={garment} category={selectedCategory} variant="contain" decorative className="size-full" />}
              placeholderPreview={<GarmentSilhouette category={selectedCategory} color={hex} variant="contain" />}
              aside={
                <div>
                  <label className="form-label" htmlFor={id + '-name'}>衣物名称 <span aria-hidden="true" className="text-danger">*</span></label>
                  <Input id={id + '-name'} name="name" defaultValue={garment?.name} placeholder="例如：米色防风风衣" required {...controlError('name')} />
                  {fieldError('name')}
                </div>
              } />
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="form-label" htmlFor={id + '-category'}>品类 <span aria-hidden="true" className="text-danger">*</span></label>
                <GarmentCategoryPicker ref={categoryTrigger} id={id + '-category'} selected={selectedCategory}
                  onSelect={(category) => {
                    if (category.id !== selectedCategory?.id) { setCategoryId(String(category.id)); fieldChanged() }
                    if (invalid?.field === 'category') setInvalid(undefined)
                  }}
                  categories={categories} disabled={busy || categories.length === 0}
                  invalid={invalid?.field === 'category'} describedBy={invalid?.field === 'category' ? errorId : undefined} />
                {fieldError('category')}
              </div>
              <div className="min-w-0">
                <label className="form-label" htmlFor={id + '-status'}>状态 <span aria-hidden="true" className="text-danger">*</span></label>
                <Select id={id + '-status'} label="状态" value={status}
                  onChange={(value) => { setStatus(value as GarmentStatus); fieldChanged(); if (invalid?.field.startsWith('sold_')) setInvalid(undefined) }}
                  required options={statuses.map((value) => ({ value, label: statusLabels[value] }))} disabled={busy} />
              </div>
            </div>
            <fieldset aria-labelledby={id + '-season-label'} className="min-w-0" {...controlError('season')}>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span id={id + '-season-label'} className="text-sm font-medium text-ink">适穿季节 <span aria-hidden="true" className="text-danger">*</span></span>
                <button type="button" aria-pressed={selectedSeasons.length === seasons.length}
                  onClick={() => { setSelectedSeasons([...seasons]); fieldChanged(); if (invalid?.field === 'season') setInvalid(undefined) }}
                  className="relative min-h-7 rounded-full px-2 py-0.5 text-xs font-medium text-dim transition-colors after:absolute after:-inset-y-2 after:inset-x-0 hover:bg-subtle hover:text-ink aria-pressed:bg-mark aria-pressed:text-accent">
                  四季通用
                </button>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {seasons.map((season, index) => {
                  const { icon: Icon, short } = seasonInfo[season]
                  return <button type="button" key={season} ref={index === 0 ? firstSeason : undefined}
                    {...(index === 0 ? controlError('season') : {})} aria-pressed={selectedSeasons.includes(season)} onClick={() => toggleSeason(season)}
                    className="choice touch-target border border-line bg-panel px-1.5 aria-pressed:border-accent/40 aria-pressed:bg-mark">
                    <Icon size={14} className="shrink-0" aria-hidden="true" />{short}
                  </button>
                })}
              </div>
              {fieldError('season')}
            </fieldset>
          </section>

          <section aria-labelledby={id + '-purchase'} className="space-y-3.5 border-t border-line pt-5">
            <h3 id={id + '-purchase'} className="text-xs font-semibold tracking-wide text-dim">购入与穿着</h3>
            <div className="grid grid-cols-1 gap-3 min-[320px]:grid-cols-2">
              <div className="min-w-0">
                <label className="form-label" htmlFor={id + '-purchase_date'}>购入日期 <span aria-hidden="true" className="text-danger">*</span></label>
                <Input id={id + '-purchase_date'} name="purchase_date" type="date" value={purchaseDate} onChange={(event) => setEditedPurchaseDate(event.target.value)}
                  className={dateControlClass} min="0001-01-01" max="9999-12-31" required {...controlError('purchase_date')} />
                {fieldError('purchase_date')}
              </div>
              <div className="min-w-0">
                <label className="form-label" htmlFor={id + '-purchase_price'}>购入金额 <span aria-hidden="true" className="text-danger">*</span></label>
                <PriceInput id={id + '-purchase_price'} name="purchase_price" currency={currency}
                  defaultValue={garment?.purchase_price ?? 0} required {...controlError('purchase_price')} />
                {fieldError('purchase_price')}
              </div>
              <div className="col-start-1 min-w-0">
                <label className="form-label" htmlFor={id + '-wear_count'}>{garment ? '校准穿着次数' : '初始穿着次数'} <span aria-hidden="true" className="text-danger">*</span></label>
                <div className="relative">
                  <Input id={id + '-wear_count'} name="wear_count" type="number" min="0" max={Number.MAX_SAFE_INTEGER}
                    step="1" inputMode="numeric" defaultValue={garment?.wear_count ?? 0} className="pr-8" required {...controlError('wear_count')} />
                  <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 grid content-center text-sm text-dim">次</span>
                </div>
                {fieldError('wear_count')}
              </div>
              <div hidden={status !== 'sold'} className="col-start-1 min-w-0">
                <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-1">
                  <label className="text-sm font-medium text-ink" htmlFor={id + '-sold_date'}>售出日期</label>
                  <span id={id + '-sold-hint'} className="text-xs text-dim">留空今天</span>
                </div>
                <Input id={id + '-sold_date'} name="sold_date" type="date" min="0001-01-01" max="9999-12-31" className={dateControlClass}
                  defaultValue={garment?.sold_date ?? ''} disabled={status !== 'sold'} {...controlError('sold_date')}
                  aria-describedby={invalid?.field === 'sold_date' ? id + '-sold-hint ' + errorId : id + '-sold-hint'} />
                {fieldError('sold_date')}
              </div>
              <div hidden={status !== 'sold'} className="min-w-0 min-[320px]:col-start-2">
                <label className="form-label" htmlFor={id + '-sold_price'}>售出金额</label>
                <PriceInput id={id + '-sold_price'} name="sold_price" currency={currency}
                  defaultValue={garment?.sold_price ?? ''} disabled={status !== 'sold'} {...controlError('sold_price')} />
                {fieldError('sold_price')}
              </div>
            </div>
          </section>

          <section className="border-t border-line pt-3">
            <h3>
              <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg py-1 text-left text-sm font-semibold text-ink hover:text-accent"
                aria-controls={id + '-attributes'} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                <span>扩展属性 <span className="ml-1.5 text-xs font-normal text-dim">品牌、颜色、材质与备注</span></span>
                <ChevronDown size={16} aria-hidden="true" className={cn('shrink-0 text-dim transition-transform', expanded && 'rotate-180')} />
              </button>
            </h3>
            <div id={id + '-attributes'} hidden={!expanded} className="pt-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <p className="form-label" id={id + '-swatches'}>常用颜色</p>
                  <div role="group" aria-labelledby={id + '-swatches'} className="grid grid-cols-6 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-1">
                    {swatches.map(({ label, hex: value }) => <button key={value} type="button" aria-label={label} title={label}
                      aria-pressed={selectedSwatch?.hex === value} onClick={() => selectSwatch(value, label)}
                      className="touch-square grid size-10 place-items-center justify-self-center rounded-lg border border-transparent hover:bg-rail aria-pressed:border-accent/45 aria-pressed:bg-mark sm:size-9">
                      <span className="grid size-6 place-items-center rounded-full border border-control/75 sm:size-5" style={{ backgroundColor: value }}>
                        {selectedSwatch?.hex === value && <Check size={14} aria-hidden="true" className="rounded-full bg-panel text-ink" />}
                      </span>
                    </button>)}
                    {/* 移动端：第二行色板右侧的图标入口；桌面端行尾完整按钮 */}
                    <button type="button" aria-label="自定义颜色" aria-haspopup="dialog" aria-expanded={colorPickerOpen}
                      aria-pressed={customSelected} onClick={() => setColorPickerOpen(true)}
                      className="touch-square relative grid size-10 place-items-center justify-self-center rounded-lg border border-transparent hover:bg-rail aria-pressed:border-accent/45 aria-pressed:bg-mark sm:hidden sm:size-9">
                      {customHex
                        ? <>
                          <span className="grid size-6 place-items-center rounded-full border border-control/75 sm:size-5" style={{ backgroundColor: customHex }}>
                            {customSelected && <Check size={14} aria-hidden="true" className="rounded-full bg-panel text-ink" />}
                          </span>
                          {/* 有自定义色预览时，用吸管角标标识取色器入口。 */}
                          <span aria-hidden="true"
                            className="absolute -right-0.5 -top-0.5 grid size-4 place-items-center rounded-full border border-line bg-panel text-ink/60">
                            <Pipette size={10} />
                          </span>
                        </>
                        : <Pipette size={18} aria-hidden="true" className="text-dim sm:hidden" />}
                    </button>
                    <button type="button" aria-haspopup="dialog" aria-expanded={colorPickerOpen} aria-pressed={customSelected}
                      onClick={() => setColorPickerOpen(true)}
                      className={cn('ml-auto hidden min-h-11 cursor-pointer items-center gap-2 rounded-lg border bg-panel px-3 text-sm font-medium transition-colors hover:border-control/70 sm:inline-flex',
                        customSelected ? 'border-accent/45 bg-mark' : 'border-line')}>
                      {customHex
                        ? <span aria-hidden="true" className="size-5 rounded-full border border-control/75" style={{ backgroundColor: customHex }} />
                        : <Pipette size={16} aria-hidden="true" className="text-dim" />}
                      自定义颜色
                    </button>
                  </div>
                  {colorPickerOpen && <ColorPickerDialog color={customHex || selectedHex || '#5d709a'} onClose={() => setColorPickerOpen(false)}
                    onSelect={(next) => {
                      setColorPickerOpen(false)
                      if (next !== selectedHex || (customHex && !customSelected)) changeCustomColor(next, true)
                    }} />}
                </div>
                <div>
                  <label className="form-label" htmlFor={id + '-color'}>颜色名称</label>
                  <Input id={id + '-color'} name="color" value={colorName.value} onChange={(event) => changeColorName(event.target.value)} />
                </div>
                <div>
                  <label className="form-label" htmlFor={id + '-hex'}>十六进制色值</label>
                  <Input id={id + '-hex'} name="color_hex" spellCheck={false} placeholder="#5D709A" value={hex}
                    {...controlError('color_hex')} onChange={(event) => changeCustomColor(event.target.value)} />
                  {fieldError('color_hex')}
                </div>
                {attributes.map(({ key, label }) => <div key={key}>
                  <label className="form-label" htmlFor={id + '-' + key}>{label}</label>
                  <Input id={id + '-' + key} name={key} defaultValue={garment?.[key]} />
                </div>)}
                <div className="col-span-2 grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="form-label" htmlFor={id + '-care'}>护理说明</label>
                    <Textarea id={id + '-care'} name="care_notes" defaultValue={garment?.care_notes} />
                  </div>
                  <div>
                    <label className="form-label" htmlFor={id + '-notes'}>备注</label>
                    <Textarea id={id + '-notes'} name="notes" defaultValue={garment?.notes} />
                  </div>
                </div>
              </div>
            </div>
          </section>
        </fieldset>
      </form>
    </Dialog>
  )
}

export default GarmentFormDialog
