import { Check, Save } from 'lucide-react'
import { useId, useRef, useState, type FormEvent } from 'react'
import { errorMessage } from '@/api/client'
import { saveGarment, uploadGarmentImage } from '@/api/garments'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { seasons, seasonInfo, statuses, statusLabels } from '@/lib/catalog'
import { HEX_COLOR } from '@/lib/format'
import { useUnsavedChanges } from '@/lib/useUnsavedChanges'
import { toast } from '@/stores/useToastStore'
import type { Category, Garment, GarmentInput, GarmentStatus, Season } from '@/types/api'
import { categoryOptions } from './categoryOptions'
import { GarmentImage } from './GarmentImage'
import { ImagePicker } from './ImagePicker'

const swatches = [
  { label: '墨黑', hex: '#29292e' }, { label: '白色', hex: '#faf9f5' },
  { label: '浅灰', hex: '#b6b6bb' }, { label: '米色', hex: '#d8c8af' },
  { label: '棕色', hex: '#855e4e' }, { label: '藏蓝', hex: '#343f5c' },
  { label: '靛青', hex: '#5d709a' }, { label: '橄榄绿', hex: '#6d795d' },
  { label: '酒红', hex: '#8d4754' },
]

const attributes = [
  { key: 'brand', label: '品牌' }, { key: 'size', label: '尺码' },
  { key: 'material', label: '材质' }, { key: 'storage_location', label: '存放位置' },
  { key: 'purchase_channel', label: '购入渠道' },
] as const

interface GarmentFormProps {
  garment?: Garment
  categories: Category[]
  onClose: () => void
  onChanged: () => void
  onSaved: (garment: Garment) => void
}

export function GarmentFormDialog({ garment, categories, onClose, onChanged, onSaved }: GarmentFormProps) {
  const id = useId()
  const [categoryId, setCategoryId] = useState(garment ? String(garment.category_id) : '')
  const [status, setStatus] = useState<GarmentStatus>(garment?.status ?? 'active')
  const [selectedSeasons, setSelectedSeasons] = useState<Season[]>(garment?.seasons ?? [])
  const [file, setFile] = useState<File | null>(null)
  const [color, setColor] = useState(garment?.color ?? '')
  const [hex, setHex] = useState(garment?.color_hex ?? '')
  const [saved, setSaved] = useState<Garment>()
  const [fieldDirty, setFieldDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [invalid, setInvalid] = useState<'category' | 'season' | 'hex'>()
  const countBaseline = useRef(garment?.wear_count ?? 0)
  const categoryTrigger = useRef<HTMLButtonElement>(null)
  const firstSeason = useRef<HTMLButtonElement>(null)
  const hexInput = useRef<HTMLInputElement>(null)
  const selectedGroup = categories.find((category) => String(category.id) === categoryId)?.group_name
  const dirty = fieldDirty || file !== null
  useUnsavedChanges(dirty)

  function close() {
    if (!busy && (!dirty || window.confirm(saved ? '还有未保存的修改或图片，确定关闭？' : '确定放弃尚未保存的修改？'))) onClose()
  }

  function toggleSeason(season: Season) {
    setFieldDirty(true)
    if (invalid === 'season') setInvalid(undefined)
    setSelectedSeasons((current) => current.includes(season)
      ? current.filter((item) => item !== season) : [...current, season])
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!categoryId || !selectedSeasons.length || (hex.trim() && !HEX_COLOR.test(hex.trim()) && hex !== garment?.color_hex)) {
      if (!categoryId) {
        setInvalid('category')
        categoryTrigger.current?.focus()
      } else if (!selectedSeasons.length) {
        setInvalid('season')
        firstSeason.current?.focus()
      } else {
        setInvalid('hex')
        hexInput.current?.focus()
      }
      return
    }

    const values = new FormData(event.currentTarget)
    const text = (key: string) => String(values.get(key) ?? '').trim()
    const rawCount = Number(text('wear_count'))
    const input: GarmentInput = {
      name: text('name'), category_id: Number(categoryId), seasons: selectedSeasons, status,
      purchase_date: text('purchase_date'), purchase_price: Number(text('purchase_price')),
      sold_date: status === 'sold' ? text('sold_date') || null : null,
      sold_price: status === 'sold' && text('sold_price') ? Number(text('sold_price')) : null,
      brand: text('brand'), size: text('size'), color: color.trim(), color_hex: hex.trim(),
      material: text('material'), storage_location: text('storage_location'),
      purchase_channel: text('purchase_channel'), care_notes: text('care_notes'), notes: text('notes'),
      // Omit an untouched count so an independent wear entry is preserved.
      wear_count: rawCount === countBaseline.current ? undefined : rawCount,
    }
    setInvalid(undefined)
    setBusy(true)
    setError('')
    let result = saved
    try {
      if (!result || fieldDirty) {
        result = await saveGarment(input, saved?.id ?? garment?.id)
        setSaved(result)
        countBaseline.current = rawCount
        setFieldDirty(false)
        onChanged()
      }
      if (file) result = await uploadGarmentImage(result.id, file)
      toast(garment ? '衣物已更新' : '衣物已添加')
      onSaved(result)
    } catch (error) {
      setError(result && file ? `衣物资料已保存，图片上传失败。\n${errorMessage(error)}` : errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title={garment ? '编辑衣物' : '添加衣物'} size="large" onClose={close} busy={busy}>
      <form onSubmit={(event) => void submit(event)} onChange={(event) => {
        if (!(event.target instanceof HTMLInputElement && event.target.type === 'file')) setFieldDirty(true)
      }}>
        <fieldset disabled={busy} className="space-y-6 px-4 py-5 sm:px-6">
          <div className="grid gap-5 md:grid-cols-[1fr_1.65fr]">
            <div className="min-w-0 space-y-2">
              <p className="form-label">衣物图片</p>
              {garment?.image_url && !file && <GarmentImage garment={garment} group={selectedGroup} className="max-h-32 rounded-lg border border-line" />}
              <ImagePicker file={file} onChange={setFile} disabled={busy} label={garment?.image_url ? '选择替换图片' : '选择衣物图片'} />
            </div>
            <div className="grid content-start gap-x-4 gap-y-3.5 sm:grid-cols-2">
              <div className="min-w-0">
                <label className="form-label" htmlFor={id + '-name'}>衣物名称</label>
                <Input id={id + '-name'} name="name" defaultValue={garment?.name} placeholder="例如，米色风衣…" required />
              </div>
              <div className="min-w-0">
                <label className="form-label" htmlFor={id + '-category'}>品类</label>
                <Select ref={categoryTrigger} id={id + '-category'} label="品类" value={categoryId} onChange={(value) => { setCategoryId(value); setFieldDirty(true); if (invalid === 'category') setInvalid(undefined) }}
                  options={categoryOptions(categories)} disabled={busy || categories.length === 0} placeholder="选择品类"
                  invalid={invalid === 'category'} describedBy={invalid === 'category' ? id + '-category-error' : undefined} />
                {invalid === 'category' && <p id={id + '-category-error'} className="mt-1.5 text-xs text-danger" role="alert">请选择衣物品类。</p>}
              </div>
              <div>
                <label className="form-label" htmlFor={id + '-purchase_date'}>购入日期</label>
                <Input id={id + '-purchase_date'} name="purchase_date" type="date" defaultValue={garment?.purchase_date} min="0001-01-01" max="9999-12-31" required />
              </div>
              <div>
                <label className="form-label" htmlFor={id + '-purchase_price'}>购入金额</label>
                <Input id={id + '-purchase_price'} name="purchase_price" type="number" min="0" step="any" inputMode="decimal" defaultValue={garment?.purchase_price ?? 0} required />
              </div>
              <div>
                <label className="form-label" htmlFor={id + '-status'}>状态</label>
                <Select id={id + '-status'} label="状态" value={status} onChange={(value) => { setStatus(value as GarmentStatus); setFieldDirty(true) }}
                  options={statuses.map((value) => ({ value, label: statusLabels[value] }))} disabled={busy} />
              </div>
              <div>
                <label className="form-label" htmlFor={id + '-wear_count'}>{garment ? '校准穿着次数' : '初始穿着次数'}</label>
                <Input id={id + '-wear_count'} name="wear_count" type="number" min="0" max={Number.MAX_SAFE_INTEGER} step="1" inputMode="numeric" defaultValue={garment?.wear_count ?? 0} required />
              </div>
              <div hidden={status !== 'sold'}>
                <label className="form-label" htmlFor={id + '-sold_date'}>售出日期</label>
                <Input id={id + '-sold_date'} name="sold_date" type="date" min="0001-01-01" max="9999-12-31" defaultValue={garment?.sold_date ?? ''} disabled={status !== 'sold'} />
                <p className="mt-1 text-xs text-dim">留空时使用今天。</p>
              </div>
              <div hidden={status !== 'sold'}>
                <label className="form-label" htmlFor={id + '-sold_price'}>售出金额</label>
                <Input id={id + '-sold_price'} name="sold_price" type="number" min="0" step="any" inputMode="decimal" defaultValue={garment?.sold_price ?? ''} disabled={status !== 'sold'} />
              </div>
              <fieldset className="sm:col-span-2">
                <legend className="form-label">适穿季节</legend>
                <div className="flex flex-wrap gap-1.5">
                  {seasons.map((season, index) => {
                    const { icon: Icon, short } = seasonInfo[season]
                    return <button type="button" key={season} ref={index === 0 ? firstSeason : undefined} aria-pressed={selectedSeasons.includes(season)} onClick={() => toggleSeason(season)} className="choice border border-line">
                      <Icon size={14} aria-hidden="true" />{short}
                    </button>
                  })}
                  <button type="button" aria-pressed={selectedSeasons.length === seasons.length}
                    onClick={() => { setSelectedSeasons([...seasons]); setFieldDirty(true); if (invalid === 'season') setInvalid(undefined) }}
                    className="choice border border-line">
                    四季通用
                  </button>
                </div>
                {invalid === 'season' && <p className="mt-1.5 text-xs text-danger" role="alert">请至少选择一个适穿季节。</p>}
              </fieldset>
            </div>
          </div>

          <section className="border-t border-line pt-5" aria-labelledby={id + '-attributes'}>
            <h3 id={id + '-attributes'} className="mb-4 text-base font-semibold">衣物属性</h3>
            <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2 md:grid-cols-3">
              <div className="sm:col-span-2 md:col-span-3">
                <p className="form-label" id={id + '-swatches'}>常用颜色</p>
                <div role="group" aria-labelledby={id + '-swatches'} className="flex flex-wrap gap-1.5">
                  {swatches.map(({ label, hex: value }) => <button key={value} type="button" aria-label={label} title={label}
                    aria-pressed={hex.toLowerCase() === value} onClick={() => { setColor(label); setHex(value); setFieldDirty(true); if (invalid === 'hex') setInvalid(undefined) }}
                    className="grid size-10 place-items-center rounded-lg border border-line hover:border-accent aria-pressed:border-accent aria-pressed:bg-mark">
                    <span className="grid size-6 place-items-center rounded-full border border-zinc-500/45" style={{ backgroundColor: value }}>
                      {hex.toLowerCase() === value && <Check size={14} aria-hidden="true" className="rounded-full bg-panel text-ink" />}
                    </span>
                  </button>)}
                </div>
              </div>
              <div>
                <label className="form-label" htmlFor={id + '-color'}>颜色名称</label>
                <Input id={id + '-color'} name="color" value={color} onChange={(event) => setColor(event.target.value)} />
              </div>
              <div>
                <label className="form-label" htmlFor={id + '-hex'}>十六进制色值</label>
                <Input ref={hexInput} id={id + '-hex'} name="color_hex" spellCheck={false} placeholder="#5D709A…" value={hex}
                  aria-invalid={invalid === 'hex'} aria-describedby={invalid === 'hex' ? id + '-hex-error' : undefined}
                  onChange={(event) => { setHex(event.target.value); if (invalid === 'hex') setInvalid(undefined) }} />
                {invalid === 'hex' && <p id={id + '-hex-error'} className="mt-1.5 text-xs text-danger" role="alert">请输入 #RGB 或 #RRGGBB 格式的色值。</p>}
              </div>
              {attributes.map(({ key, label }) => <div key={key}>
                <label className="form-label" htmlFor={id + '-' + key}>{label}</label>
                <Input id={id + '-' + key} name={key} defaultValue={garment?.[key]} />
              </div>)}
              <div className="sm:col-span-2 md:col-span-3 grid gap-3.5 sm:grid-cols-2">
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
          </section>
        </fieldset>
        <div className="space-y-3 border-t border-line px-4 py-3 sm:px-6">
          {error && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm whitespace-pre-line text-danger">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button onClick={close} disabled={busy}>取消</Button>
            <Button type="submit" variant="primary" busy={busy}>
              {!busy && <Save size={16} aria-hidden="true" />}{busy ? '保存中…' : saved && file && !fieldDirty ? '重试上传' : '保存衣物'}
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  )
}
