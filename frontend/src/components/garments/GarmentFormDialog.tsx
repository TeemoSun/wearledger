import { ArrowLeft, ArrowRight, ChevronDown, Save } from 'lucide-react'
import { useId, useRef, useState, type FormEvent, type RefObject } from 'react'
import { ApiError, errorMessage } from '@/api/client'
import { saveGarment, uploadGarmentImage } from '@/api/garments'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { seasons } from '@/lib/catalog'
import { cn } from '@/lib/cn'
import { HEX_COLOR, isValidIsoDate } from '@/lib/format'
import { useAppToday } from '@/lib/useAppToday'
import type { DraftState } from '@/lib/useUnsavedChanges'
import { usePrefsStore } from '@/stores/usePrefsStore'
import { toast } from '@/stores/useToastStore'
import type { Category, Garment, GarmentInput, GarmentStatus, Season } from '@/types/api'
import { chineseColorName } from '@/utils/colorName'
import {
  BasicsFields,
  extendedAttributes,
  ExtendedFields,
  findSwatch,
  normalizeColorHex,
  PurchaseFields,
  WIZARD_STEPS,
  WizardPreviewStrip,
  WizardStepper,
  type ExtendedAttrKey,
  type ExtendedAttrs,
} from './GarmentFormSections'

interface GarmentFormProps {
  garment?: Garment
  categories: Category[]
  draft: DraftState
  onClose: () => void
  onChanged: (categoriesChanged: boolean) => void
  onSaved: (garment: Garment) => void
}

interface ValidationIssue {
  step: number
  field: string
  message: string
  controlId?: string
  ref?: RefObject<HTMLButtonElement | null>
}

function isValidNonNegNumber(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return false
  const num = Number(trimmed)
  return Number.isFinite(num) && num >= 0
}

function initialAttrs(garment?: Garment): ExtendedAttrs {
  return {
    brand: garment?.brand ?? '',
    size: garment?.size ?? '',
    material: garment?.material ?? '',
    storage_location: garment?.storage_location ?? '',
    purchase_channel: garment?.purchase_channel ?? '',
    care_notes: garment?.care_notes ?? '',
    notes: garment?.notes ?? '',
  }
}

export function GarmentFormDialog({ garment, categories, draft, onClose, onChanged, onSaved }: GarmentFormProps) {
  const id = useId()
  const isWizard = !garment
  const [step, setStep] = useState(0)
  const [maxVisited, setMaxVisited] = useState(0)

  const [name, setName] = useState(garment?.name ?? '')
  const [categoryId, setCategoryId] = useState(garment ? String(garment.category_id) : '')
  const [status, setStatus] = useState<GarmentStatus>(garment?.status ?? 'active')
  const [selectedSeasons, setSelectedSeasons] = useState<Season[]>(garment?.seasons ?? [])
  const [file, setFile] = useState<File | null>(null)

  const currency = usePrefsStore((state) => state.preferences?.currency_symbol ?? '¥')
  const appToday = useAppToday()

  const [saved, setSaved] = useState<Garment>()
  const [editedPurchaseDate, setEditedPurchaseDate] = useState<string>()
  const purchaseDate = editedPurchaseDate ?? saved?.purchase_date ?? garment?.purchase_date ?? appToday
  const [purchasePrice, setPurchasePrice] = useState(garment?.purchase_price_unknown ? '' : String(garment?.purchase_price ?? 0))
  const currentGarment = saved ?? garment
  const allowIncomplete = Boolean(currentGarment && (!currentGarment.purchase_date || currentGarment.purchase_price_unknown || !currentGarment.seasons.length))
  const [wearCount, setWearCount] = useState(String(garment?.wear_count ?? 0))
  const [soldDate, setSoldDate] = useState(garment?.sold_date ?? '')
  const [soldPrice, setSoldPrice] = useState(garment?.sold_price != null ? String(garment.sold_price) : '')

  const [colorName, setColorName] = useState(() => {
    const value = garment?.color ?? ''
    const swatch = findSwatch(normalizeColorHex(garment?.color_hex ?? ''))
    return { value, automatic: swatch?.label === value }
  })
  const [{ hex, customHex, customSelected }, setColorSelection] = useState(() => {
    const rawHex = garment?.color_hex ?? ''
    const selectedHex = normalizeColorHex(rawHex)
    const custom = findSwatch(selectedHex) ? '' : selectedHex
    return { hex: rawHex, customHex: custom, customSelected: !!custom }
  })
  const [attrs, setAttrs] = useState<ExtendedAttrs>(() => initialAttrs(garment))

  const extendedKeys = ['color', 'color_hex', 'care_notes', 'notes', ...extendedAttributes.map(({ key }) => key)] as const
  const [expanded, setExpanded] = useState(() => Boolean(garment && extendedKeys.some((key) => garment[key]?.trim())))
  const [fieldDirty, setFieldDirty] = useState(false)
  const [submitIntent, setSubmitIntent] = useState<'save' | 'skip'>('save')
  const [error, setError] = useState('')
  const [invalid, setInvalid] = useState<{ field: string; message: string }>()

  const { busy } = draft
  const errorId = id + '-field-error'
  const formId = id + '-form'
  const countBaseline = useRef(garment?.wear_count ?? 0)
  const colorNameLookup = useRef<Promise<string> | undefined>(undefined)
  const categoryTrigger = useRef<HTMLButtonElement>(null)
  const firstSeason = useRef<HTMLButtonElement>(null)
  const paneRefs = useRef<(HTMLDivElement | null)[]>([])

  const selectedCategory = categories.find((category) => String(category.id) === categoryId)
  const selectedHex = normalizeColorHex(hex)
  const hasExtendedDetails = Boolean(
    colorName.value.trim() || hex.trim()
    || Object.values(attrs).some((value) => value.trim()),
  )

  function scrollTop(targetStep: number) {
    requestAnimationFrame(() => paneRefs.current[targetStep]?.scrollTo({ top: 0 }))
  }

  function clearFieldError(field: string) {
    if (invalid?.field === field) setInvalid(undefined)
  }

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
    clearFieldError('color_hex')
  }

  function selectSwatch(value: string, label: string) {
    colorNameLookup.current = undefined
    setColorName({ value: label, automatic: true })
    changeColorHex(value)
  }

  function changeColorName(value: string) {
    colorNameLookup.current = undefined
    setColorName({ value, automatic: false })
    fieldChanged()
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
    void lookup.then((resolved) => {
      // 重新选色或手动改名后，只接受当前仍有效的取名结果。
      if (colorNameLookup.current === lookup && resolved) setColorName({ value: resolved, automatic: true })
    })
  }

  function changeFile(next: File | null) {
    setFile(next)
    draft.update({ dirty: fieldDirty || next !== null })
  }

  function toggleSeason(season: Season) {
    fieldChanged()
    clearFieldError('season')
    setSelectedSeasons((current) => current.includes(season)
      ? current.filter((item) => item !== season) : [...current, season])
  }

  function updateAttr(key: ExtendedAttrKey, value: string) {
    setAttrs((current) => ({ ...current, [key]: value }))
    fieldChanged()
  }

  function validateUpTo(maxStep: number): ValidationIssue | undefined {
    if (!name.trim()) return { step: 0, field: 'name', message: '请填写衣物名称。', controlId: id + '-name' }
    if (!categoryId) return { step: 0, field: 'category', message: '请选择衣物品类。', ref: categoryTrigger }
    if (!allowIncomplete && !selectedSeasons.length) return { step: 0, field: 'season', message: '请至少选择一个适穿季节。', ref: firstSeason }
    if (maxStep < 1) return undefined

    if ((!allowIncomplete || purchasePrice.trim()) && !isValidNonNegNumber(purchasePrice)) return { step: 1, field: 'purchase_price', message: '请输入大于或等于零的购入金额。', controlId: id + '-purchase_price' }
    if ((!allowIncomplete || purchaseDate) && !isValidIsoDate(purchaseDate)) return { step: 1, field: 'purchase_date', message: '请选择有效的购入日期。', controlId: id + '-purchase_date' }
    const trimmedCount = wearCount.trim()
    if (!/^\d+$/.test(trimmedCount) || Number(trimmedCount) > Number.MAX_SAFE_INTEGER) {
      return { step: 1, field: 'wear_count', message: '请输入大于或等于零的整数次数。', controlId: id + '-wear_count' }
    }
    if (status === 'sold' && soldDate.trim() && !isValidIsoDate(soldDate.trim())) {
      return { step: 1, field: 'sold_date', message: '请选择有效的售出日期。', controlId: id + '-sold_date' }
    }
    if (status === 'sold' && soldPrice.trim() && !isValidNonNegNumber(soldPrice)) {
      return { step: 1, field: 'sold_price', message: '请输入大于或等于零的售出金额。', controlId: id + '-sold_price' }
    }
    if (maxStep < 2) return undefined

    if (hex.trim() && !HEX_COLOR.test(hex.trim()) && hex !== garment?.color_hex) {
      return { step: 2, field: 'color_hex', message: '请输入 #RGB 或 #RRGGBB 格式的色值。', controlId: id + '-hex' }
    }
    return undefined
  }

  function focusIssue(issue: ValidationIssue) {
    if (isWizard && issue.step !== step) setStep(issue.step)
    if (!isWizard && issue.field === 'color_hex') setExpanded(true)
    setInvalid({ field: issue.field, message: issue.message })
    requestAnimationFrame(() => {
      if (issue.ref?.current) issue.ref.current.focus()
      else if (issue.controlId) document.getElementById(issue.controlId)?.focus()
    })
  }

  function goToStep(target: number) {
    if (!isWizard || busy || target === step) return
    if (target > step) {
      const issue = validateUpTo(target - 1)
      if (issue) { focusIssue(issue); return }
    }
    setInvalid(undefined)
    setStep(target)
    setMaxVisited((current) => Math.max(current, target))
    scrollTop(target)
  }

  async function submitForm(intent: 'save' | 'skip' = 'save') {
    if (busy) return
    const issue = validateUpTo(intent === 'skip' ? 1 : 2)
    if (issue) { focusIssue(issue); return }

    const rawCount = Number(wearCount.trim())
    const trimmedSoldDate = soldDate.trim()
    const trimmedSoldPrice = soldPrice.trim()
    const input: GarmentInput = {
      name: name.trim(),
      category_id: Number(categoryId),
      seasons: selectedSeasons,
      status,
      purchase_date: purchaseDate,
      purchase_price: Number(purchasePrice.trim()),
      purchase_price_unknown: !purchasePrice.trim(),
      sold_date: status === 'sold' ? trimmedSoldDate || null : null,
      sold_price: status === 'sold' && trimmedSoldPrice ? Number(trimmedSoldPrice) : null,
      brand: attrs.brand.trim(),
      size: attrs.size.trim(),
      color: colorName.value.trim(),
      color_hex: hex.trim(),
      material: attrs.material.trim(),
      storage_location: attrs.storage_location.trim(),
      purchase_channel: attrs.purchase_channel.trim(),
      care_notes: attrs.care_notes.trim(),
      notes: attrs.notes.trim(),
      // Omit an untouched count so an independent wear entry is preserved.
      wear_count: rawCount === countBaseline.current ? undefined : rawCount,
      version: (saved ?? garment)?.version,
    }

    const lookup = colorNameLookup.current
    setInvalid(undefined)
    setSubmitIntent(intent)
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
        onChanged(!previous || previous.category_id !== input.category_id || previous.purchase_price !== input.purchase_price || Boolean(previous.purchase_price_unknown) !== Boolean(input.purchase_price_unknown))
      }
      if (file) {
        uploading = true
        result = await uploadGarmentImage(result.id, file)
      }
      toast(garment ? '衣物已更新' : '衣物已添加')
      onSaved(result)
    } catch (err) {
      setError(uploading ? `衣物资料已保存，图片上传失败。\n${errorMessage(err)}` : errorMessage(err))
      if (!uploading && err instanceof ApiError && err.status === 409) onChanged(true)
    } finally {
      draft.update({ busy: false })
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isWizard && step < 2) {
      goToStep(step + 1)
      return
    }
    void submitForm('save')
  }

  const retryUpload = Boolean(saved && file && !fieldDirty)

  const basicsNode = (
    <BasicsFields
      id={id}
      errorId={errorId}
      invalid={invalid}
      busy={busy}
      garment={garment}
      categories={categories}
      selectedCategory={selectedCategory}
      categoryTrigger={categoryTrigger}
      firstSeason={firstSeason}
      name={name}
      onNameChange={(value) => { setName(value); fieldChanged(); clearFieldError('name') }}
      onSelectCategory={(category) => {
        if (category.id !== selectedCategory?.id) { setCategoryId(String(category.id)); fieldChanged() }
        clearFieldError('category')
      }}
      status={status}
      onStatusChange={(next) => { setStatus(next); fieldChanged(); if (invalid?.field.startsWith('sold_')) setInvalid(undefined) }}
      showStatusInline={!isWizard}
      seasonOptional={allowIncomplete}
      selectedSeasons={selectedSeasons}
      onToggleSeason={toggleSeason}
      onSelectAllSeasons={() => { setSelectedSeasons([...seasons]); fieldChanged(); clearFieldError('season') }}
      file={file}
      onFileChange={changeFile}
      hex={hex}
    />
  )

  const purchaseNode = (
    <PurchaseFields
      id={id}
      errorId={errorId}
      invalid={invalid}
      busy={busy}
      isEdit={!isWizard}
      allowIncomplete={allowIncomplete}
      currency={currency}
      purchaseDate={purchaseDate}
      onPurchaseDateChange={(value) => { setEditedPurchaseDate(value); fieldChanged(); clearFieldError('purchase_date') }}
      purchasePrice={purchasePrice}
      onPurchasePriceChange={(value) => { setPurchasePrice(value); fieldChanged(); clearFieldError('purchase_price') }}
      wearCount={wearCount}
      onWearCountChange={(value) => { setWearCount(value); fieldChanged(); clearFieldError('wear_count') }}
      status={status}
      onStatusChange={(next) => { setStatus(next); fieldChanged(); if (invalid?.field.startsWith('sold_')) setInvalid(undefined) }}
      showStatusField={isWizard}
      soldDate={soldDate}
      onSoldDateChange={(value) => { setSoldDate(value); fieldChanged(); clearFieldError('sold_date') }}
      soldPrice={soldPrice}
      onSoldPriceChange={(value) => { setSoldPrice(value); fieldChanged(); clearFieldError('sold_price') }}
    />
  )

  const extendedNode = (
    <ExtendedFields
      id={id}
      errorId={errorId}
      invalid={invalid}
      hex={hex}
      customHex={customHex}
      customSelected={customSelected}
      colorName={colorName.value}
      onSelectSwatch={selectSwatch}
      onChangeColorName={changeColorName}
      onChangeCustomColor={changeCustomColor}
      attrs={attrs}
      onAttrChange={updateAttr}
    />
  )

  const footerNode = (
    <div className="space-y-2">
      {error && <p role="alert" className="rounded-lg bg-danger-bg p-2.5 text-sm whitespace-pre-line text-danger">{error}</p>}
      {!isWizard && (
        <div className="grid grid-cols-2 gap-2.5 sm:flex sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>取消</Button>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            {!busy && <Save size={16} aria-hidden="true" />}{busy ? '保存中…' : retryUpload ? '重试上传' : '保存衣物'}
          </Button>
        </div>
      )}
      {isWizard && step === 0 && (
        <div className="grid grid-cols-2 gap-2.5 sm:flex sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>取消</Button>
          <Button type="submit" form={formId} variant="primary" disabled={busy}>
            下一步<ArrowRight size={16} aria-hidden="true" />
          </Button>
        </div>
      )}
      {isWizard && step === 1 && (
        <div className="flex flex-wrap items-center gap-2 sm:justify-between">
          <Button variant="ghost" onClick={() => goToStep(0)} disabled={busy} className="px-2.5">
            <ArrowLeft size={16} aria-hidden="true" />上一步
          </Button>
          <div className="flex flex-1 items-center justify-end gap-2 sm:flex-initial">
            <Button variant="secondary" onClick={() => void submitForm('skip')} busy={busy && submitIntent === 'skip'} disabled={busy}
              className="flex-1 sm:flex-initial">
              {!(busy && submitIntent === 'skip') && <Save size={16} aria-hidden="true" />}
              {busy && submitIntent === 'skip' ? '保存中…' : retryUpload ? '重试上传' : '直接保存'}
            </Button>
            <Button type="submit" form={formId} variant="primary" disabled={busy} className="flex-1 sm:flex-initial">
              下一步<ArrowRight size={16} aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
      {isWizard && step === 2 && (
        <div className="flex items-center gap-2.5 sm:justify-between">
          <Button variant="ghost" onClick={() => goToStep(1)} disabled={busy} className="px-2.5">
            <ArrowLeft size={16} aria-hidden="true" />上一步
          </Button>
          <Button type="submit" form={formId} variant="primary" busy={busy} className="flex-1 sm:flex-initial">
            {!busy && <Save size={16} aria-hidden="true" />}
            {busy ? '保存中…' : retryUpload ? '重试上传' : hasExtendedDetails ? '保存衣物' : '跳过并保存'}
          </Button>
        </div>
      )}
    </div>
  )

  const wizardStepsContent = [
    basicsNode,
    purchaseNode,
    <div key="details" className="space-y-4">
      <WizardPreviewStrip name={name} category={selectedCategory} file={file} hex={hex} colorName={colorName.value} />
      {extendedNode}
    </div>,
  ]

  return (
    <Dialog
      title={garment ? '编辑衣物' : '添加衣物'}
      size="large"
      onClose={onClose}
      busy={busy}
      className={isWizard ? 'h-[min(38rem,85dvh)]' : undefined}
      bodyClassName={isWizard ? 'flex flex-col overflow-hidden' : undefined}
      footer={footerNode}
    >
      <form id={formId} noValidate onSubmit={handleFormSubmit} className={isWizard ? 'flex min-h-0 flex-1 flex-col' : undefined}>
        {isWizard ? (
          <>
            <WizardStepper step={step} maxVisited={maxVisited} onSelectStep={goToStep} disabled={busy} />
            <div className="min-h-0 flex-1 overflow-hidden">
              <div
                className="flex h-full w-[300%] motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)]"
                style={{ transform: `translateX(-${(step * 100) / 3}%)` }}
              >
                {WIZARD_STEPS.map((meta, index) => (
                  <div
                    key={meta.key}
                    ref={(el) => { paneRefs.current[index] = el }}
                    inert={step !== index}
                    aria-hidden={step !== index}
                    className="h-full w-1/3 shrink-0 overflow-y-auto overscroll-contain scroll-py-3"
                  >
                    <fieldset disabled={busy} className="min-w-0 space-y-4 px-4 py-4 sm:space-y-5 sm:px-6 sm:py-5">
                      <h3 className="sr-only">{meta.title}</h3>
                      {wizardStepsContent[index]}
                    </fieldset>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : (
          <fieldset disabled={busy} className="min-w-0 space-y-4 px-4 py-4 sm:space-y-5 sm:px-6 sm:py-5">
            <section aria-labelledby={id + '-basics'} className="space-y-3.5">
              <h3 id={id + '-basics'} className="sr-only">基本信息</h3>
              {basicsNode}
            </section>
            <section aria-labelledby={id + '-purchase'} className="space-y-3.5 border-t border-line pt-5">
              <h3 id={id + '-purchase'} className="text-xs font-semibold tracking-wide text-dim">购入与穿着</h3>
              {purchaseNode}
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
                {extendedNode}
              </div>
            </section>
          </fieldset>
        )}
      </form>
    </Dialog>
  )
}

export default GarmentFormDialog
