import { Pencil, Plus, Shirt, Tags, Trash2 } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { api, ApiError, errorMessage, json } from '@/api/client'
import { PageHeading } from '@/components/layout/PageHeading'
import { groupCategories } from '@/components/garments/categoryOptions'
import { Button, buttonClass } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Dialog } from '@/components/ui/Dialog'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { categoryIcons, groupIcons, groups } from '@/lib/catalog'
import { money, number } from '@/lib/format'
import { useCategories } from '@/lib/useCategories'
import { useDraftProtection, useDraftState, type DraftState } from '@/lib/useUnsavedChanges'
import { usePrefsStore } from '@/stores/usePrefsStore'
import { toast } from '@/stores/useToastStore'
import type { Category, CategoryGroup, CategoryInput } from '@/types/api'

const defaultIcons: Record<CategoryGroup, string> = {
  上装: 'shirt', 内搭: 'layers', 外套: 'shirt', 下装: 'scissors', 连身: 'shirt', 运动: 'activity', 鞋履: 'footprints', 配饰: 'shopping-bag',
}

function CategoryDialog({ category, draft, onClose, onSaved }: {
  category?: Category; draft: DraftState; onClose: () => void; onSaved: () => void
}) {
  const id = useId()
  const [group, setGroup] = useState<CategoryGroup>(category?.group_name ?? '上装')
  const [icon, setIcon] = useState(category?.icon ?? 'shirt')
  const [error, setError] = useState('')
  const [invalid, setInvalid] = useState<{ field: 'name' | 'sort'; message: string }>()
  const { busy } = draft
  const controlError = (field: 'name' | 'sort') => ({
    'aria-invalid': invalid?.field === field,
    'aria-describedby': invalid?.field === field ? id + '-' + field + '-error' : undefined,
  })

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const values = new FormData(form)
    const body: CategoryInput = { group_name: group, icon, name: String(values.get('name')).trim(), sort_order: Number(values.get('sort_order')) }
    const sortInput = form.elements.namedItem('sort_order') as HTMLInputElement
    const issue = !body.name ? { field: 'name', message: '请填写品类名称。' } as const
      : !sortInput.validity.valid ? { field: 'sort', message: '请输入整数排序值。' } as const : undefined
    if (issue) {
      setInvalid(issue)
      requestAnimationFrame(() => document.getElementById(id + '-' + issue.field)?.focus())
      return
    }
    setInvalid(undefined)
    draft.update({ busy: true })
    setError('')
    try {
      await api<Category>(category ? `/categories/${category.id}` : '/categories', json(category ? 'PUT' : 'POST', body))
      toast(category ? '品类已更新' : '品类已添加')
      onSaved()
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setInvalid({ field: 'name', message: errorMessage(error) })
        requestAnimationFrame(() => document.getElementById(id + '-name')?.focus())
      } else {
        setError(errorMessage(error))
      }
    } finally {
      draft.update({ busy: false })
    }
  }

  const icons = Object.entries(categoryIcons).map(([value, { label }]) => ({ value, label }))
  if (!Object.hasOwn(categoryIcons, icon)) icons.push({ value: icon, label: '原有图标' })

  return (
    <Dialog title={category ? '编辑品类' : '添加品类'} size="small" onClose={onClose} busy={busy}>
      <form noValidate onSubmit={(event) => void submit(event)} onChange={(event) => {
        draft.update({ dirty: true })
        if ((event.target as HTMLElement).id === id + '-' + invalid?.field) setInvalid(undefined)
      }} className="space-y-4 p-4 sm:p-6">
        <fieldset disabled={busy} className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="form-label" htmlFor={id + '-name'}>品类名称 <span aria-hidden="true" className="text-danger">*</span></label>
            <Input id={id + '-name'} name="name" defaultValue={category?.name} placeholder="例如，羊毛开衫…" required {...controlError('name')} />
            {invalid?.field === 'name' && <p id={id + '-name-error'} role="alert" className="mt-1 text-sm text-danger">{invalid.message}</p>}
          </div>
          <div>
            <label className="form-label" htmlFor={id + '-group'}>所属分组 <span aria-hidden="true" className="text-danger">*</span></label>
            <Select id={id + '-group'} label="所属分组" required value={group} options={groups.map((value) => ({ value, label: value }))}
              onChange={(value) => { setGroup(value as CategoryGroup); if (!category) setIcon(defaultIcons[value as CategoryGroup]); draft.update({ dirty: true }) }} disabled={busy} />
          </div>
          <div>
            <label className="form-label" htmlFor={id + '-icon'}>品类图标</label>
            <Select id={id + '-icon'} label="品类图标" value={icon} options={icons}
              onChange={(value) => { setIcon(value); draft.update({ dirty: true }) }} disabled={busy} />
          </div>
          <div className="col-span-2">
            <label className="form-label" htmlFor={id + '-sort'}>排序值 <span aria-hidden="true" className="text-danger">*</span></label>
            <Input id={id + '-sort'} name="sort_order" type="number" step="1" inputMode="numeric" defaultValue={category?.sort_order ?? 0} required {...controlError('sort')} />
            {invalid?.field === 'sort' && <p id={id + '-sort-error'} role="alert" className="mt-1 text-sm text-danger">{invalid.message}</p>}
            <p className="mt-1.5 text-xs text-dim">数值越小，品类在同组中越靠前。</p>
          </div>
        </fieldset>
        {error && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button disabled={busy} onClick={onClose}>取消</Button>
          <Button variant="primary" type="submit" busy={busy}>{busy ? '保存中…' : '保存品类'}</Button>
        </div>
      </form>
    </Dialog>
  )
}

export default function CategoriesPage() {
  const { data, error, loading, reload } = useCategories()
  const currency = usePrefsStore((state) => state.preferences?.currency_symbol ?? '¥')
  const [editor, setEditor] = useState<{ category?: Category }>()
  const [removal, setRemoval] = useState<Category>()
  const draft = useDraftState()
  function closeEditor() {
    draft.clear()
    setEditor(undefined)
  }
  const protection = useDraftProtection(({ currentLocation, nextLocation }) => {
    const { dirty, busy } = draft.current.current
    return (dirty || busy) && currentLocation.pathname !== nextLocation.pathname
  }, draft.dirty || draft.busy, draft.busy, closeEditor)

  return (
    <>
      <PageHeading title="品类管理" description="按分组查看衣物件数与购入金额，整理衣橱的分类。">
        <Button variant="primary" onClick={() => setEditor({})}><Plus size={18} aria-hidden="true" />添加品类</Button>
      </PageHeading>
      {error && <Card className="mb-4"><ErrorState message={error} retry={reload} /></Card>}
      {loading && !data && <Card><LoadingState /></Card>}
      {data?.length === 0 && <Card><EmptyState title="还没有品类" description="添加一个品类，衣物入库时就能归类。" icon={Tags}>
        <Button variant="primary" onClick={() => setEditor({})}>添加品类</Button>
      </EmptyState></Card>}
      {data && data.length > 0 && <Card className="max-w-5xl divide-y divide-line overflow-hidden">
        {groupCategories(data).map(({ group, items }) => {
          const Icon = groupIcons[group]
          const { count, spend } = items.reduce((sum, item) => ({
            count: sum.count + item.count, spend: sum.spend + item.total_price,
          }), { count: 0, spend: 0 })
          return <section key={group} aria-label={group} className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line bg-rail px-3 py-2.5 sm:px-5">
              <h2 className="flex items-center gap-2 font-semibold"><Icon size={17} aria-hidden="true" className="text-accent" />{group}</h2>
              <p className="text-xs text-dim wrap-anywhere sm:text-sm">{number(count)} 件 <span className="mx-1" aria-hidden="true">·</span> {money(spend, currency)}</p>
            </div>
            <ul className="px-3 sm:px-5">
              {items.map((category) => {
                const CategoryIcon = categoryIcons[category.icon as keyof typeof categoryIcons]?.icon ?? groupIcons[group]
                // The name is the link to the wardrobe; the pencil edits. One row, two clear targets,
                // instead of a repeated pair of ghost buttons on every line.
                return <li key={category.id} className="data-row flex min-w-0 items-center gap-0.5 py-1 sm:gap-3">
                  <Link to={`/wardrobe?category_id=${category.id}`}
                    className="grid min-h-11 min-w-0 flex-1 content-center gap-x-4 rounded-md px-1 py-1.5 text-sm hover:text-accent sm:grid-cols-[minmax(0,1fr)_5rem_minmax(5rem,9rem)] sm:items-baseline">
                    <span className="flex min-w-0 items-start gap-2 font-semibold">
                      <CategoryIcon size={16} aria-hidden="true" className="mt-0.5 hidden shrink-0 text-accent sm:block" />
                      <span className="min-w-0 wrap-anywhere">{category.name}</span>
                    </span>
                    <span className="hidden text-right text-dim sm:block">{number(category.count)} 件</span>
                    <span className="hidden text-right text-dim wrap-anywhere sm:block">{money(category.total_price, currency)}</span>
                    <span className="text-xs text-dim wrap-anywhere sm:hidden">{number(category.count)} 件　{money(category.total_price, currency)}</span>
                  </Link>
                  <Button variant="ghost" size="icon" onClick={() => setEditor({ category })} aria-label={`编辑 ${category.name}`} className="text-dim hover:text-ink">
                    <Pencil size={16} aria-hidden="true" />
                  </Button>
                  {/* A category with garments stays clickable so touch and keyboard users learn why it can't be removed. */}
                  <Button variant="ghost" size="icon" className={category.count ? 'text-dim/60 hover:text-danger' : 'text-danger'}
                    onClick={() => setRemoval(category)}
                    aria-label={category.count ? `删除 ${category.name}（有 ${number(category.count)} 件衣物）` : `删除 ${category.name}`}>
                    <Trash2 size={16} aria-hidden="true" />
                  </Button>
                </li>
              })}
            </ul>
          </section>
        })}
      </Card>}
      {editor && <CategoryDialog category={editor.category} draft={draft}
        onClose={() => protection.requestClose(draft, closeEditor)} onSaved={() => { closeEditor(); reload() }} />}
      {protection.confirmation && <ConfirmDialog {...protection.confirmation} />}
      {removal && removal.count > 0 && <Dialog title="暂时无法删除品类" size="small" onClose={() => setRemoval(undefined)}
        description={`“${removal.name}”下还有 ${number(removal.count)} 件衣物。先把它们改到其他品类，再删除这个品类。`}>
        <div className="flex flex-wrap justify-end gap-2 p-4 pt-0 sm:p-6 sm:pt-0">
          <Button onClick={() => setRemoval(undefined)}>知道了</Button>
          <Link to={`/wardrobe?category_id=${removal.id}`} className={buttonClass('primary')}
            onClick={() => setRemoval(undefined)}><Shirt size={16} aria-hidden="true" />去衣橱查看这些衣物</Link>
        </div>
      </Dialog>}
      {removal && !removal.count && <ConfirmDialog title="删除品类？" description={`“${removal.name}”将从品类列表中永久移除。`}
        action="删除品类" onClose={() => setRemoval(undefined)} onConfirm={async () => {
          await api<void>(`/categories/${removal.id}`, { method: 'DELETE' })
          toast('品类已删除')
          reload()
        }}
        errorText={(error) => {
          if (error instanceof ApiError && error.status === 409) {
            reload()
            return '该品类已有衣物。请到衣橱将相关衣物移至其他品类，再删除。'
          }
          return errorMessage(error)
        }} />}
    </>
  )
}
