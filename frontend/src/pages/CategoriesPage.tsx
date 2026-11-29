import { ArrowUpRight, Pencil, Plus, Tags, Trash2 } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { api, ApiError, errorMessage, json } from '@/api/client'
import { PageHeading } from '@/components/layout/PageHeading'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Dialog } from '@/components/ui/Dialog'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Tooltip } from '@/components/ui/Tooltip'
import { categoryIcons, groupIcons, groups } from '@/lib/catalog'
import { money, number } from '@/lib/format'
import { useApiData } from '@/lib/useApiData'
import { useUnsavedChanges } from '@/lib/useUnsavedChanges'
import { usePrefsStore } from '@/stores/usePrefsStore'
import { toast } from '@/stores/useToastStore'
import type { Category, CategoryGroup, CategoryInput } from '@/types/api'

const defaultIcons: Record<CategoryGroup, string> = {
  上装: 'shirt', 内搭: 'layers', 外套: 'shirt', 下装: 'scissors', 连身: 'shirt', 运动: 'activity', 鞋履: 'footprints', 配饰: 'shopping-bag',
}

function CategoryDialog({ category, onClose, onSaved }: {
  category?: Category; onClose: () => void; onSaved: () => void
}) {
  const id = useId()
  const [group, setGroup] = useState<CategoryGroup>(category?.group_name ?? '上装')
  const [icon, setIcon] = useState(category?.icon ?? 'shirt')
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useUnsavedChanges(dirty)

  function close() {
    if (!dirty || window.confirm('确定放弃尚未保存的品类修改？')) onClose()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const body: CategoryInput = { group_name: group, icon, name: String(values.get('name')).trim(), sort_order: Number(values.get('sort_order')) }
    if (!body.name) {
      setError('请填写品类名称')
      document.getElementById(id + '-name')?.focus()
      return
    }
    setBusy(true)
    setError('')
    try {
      await api<Category>(category ? `/categories/${category.id}` : '/categories', json(category ? 'PUT' : 'POST', body))
      toast(category ? '品类已更新' : '品类已添加')
      onSaved()
    } catch (error) {
      setError(errorMessage(error))
      if (error instanceof ApiError && error.status === 409) {
        requestAnimationFrame(() => document.getElementById(id + '-name')?.focus())
      }
    } finally {
      setBusy(false)
    }
  }

  const icons = Object.entries(categoryIcons).map(([value, { label }]) => ({ value, label }))
  if (!Object.hasOwn(categoryIcons, icon)) icons.push({ value: icon, label: '原有图标' })

  return (
    <Dialog title={category ? '编辑品类' : '添加品类'} size="small" onClose={close} busy={busy}>
      <form onSubmit={(event) => void submit(event)} onChange={() => setDirty(true)} className="space-y-4 p-4 sm:p-6">
        <fieldset disabled={busy} className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="form-label" htmlFor={id + '-name'}>品类名称</label>
            <Input id={id + '-name'} name="name" defaultValue={category?.name} placeholder="例如，羊毛开衫…" required />
          </div>
          <div>
            <label className="form-label" htmlFor={id + '-group'}>所属分组</label>
            <Select id={id + '-group'} label="所属分组" value={group} options={groups.map((value) => ({ value, label: value }))}
              onChange={(value) => { setGroup(value as CategoryGroup); if (!category) setIcon(defaultIcons[value as CategoryGroup]); setDirty(true) }} disabled={busy} />
          </div>
          <div>
            <label className="form-label" htmlFor={id + '-icon'}>品类图标</label>
            <Select id={id + '-icon'} label="品类图标" value={icon} options={icons}
              onChange={(value) => { setIcon(value); setDirty(true) }} disabled={busy} />
          </div>
          <div className="col-span-2">
            <label className="form-label" htmlFor={id + '-sort'}>排序值</label>
            <Input id={id + '-sort'} name="sort_order" type="number" step="1" inputMode="numeric" defaultValue={category?.sort_order ?? 0} required />
            <p className="mt-1.5 text-xs text-dim">数值越小，品类在同组中越靠前。</p>
          </div>
        </fieldset>
        {error && <p role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button disabled={busy} onClick={close}>取消</Button>
          <Button variant="primary" type="submit" busy={busy}>{busy ? '保存中…' : '保存品类'}</Button>
        </div>
      </form>
    </Dialog>
  )
}

export default function CategoriesPage() {
  const { data, error, loading, reload } = useApiData<Category[]>('/categories')
  const currency = usePrefsStore((state) => state.preferences?.currency_symbol ?? '¥')
  const [editor, setEditor] = useState<{ category?: Category }>()
  const [removal, setRemoval] = useState<Category>()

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
      {data && data.length > 0 && <div className="grid items-start gap-4 xl:grid-cols-2">
        {groups.map((group) => {
          const categories = data.filter((item) => item.group_name === group)
          if (!categories.length) return null
          const Icon = groupIcons[group]
          const count = categories.reduce((sum, item) => sum + item.count, 0)
          const spend = categories.reduce((sum, item) => sum + item.total_price, 0)
          return <section key={group} aria-label={group} className="min-w-0">
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line bg-canvas px-3 py-3 sm:px-4">
                <h2 className="flex items-center gap-2 font-semibold"><Icon size={17} aria-hidden="true" className="text-accent" />{group}</h2>
                <p className="text-sm text-dim wrap-anywhere">{number(count)} 件 <span className="mx-1" aria-hidden="true">·</span> {money(spend, currency)}</p>
              </div>
              <ul className="px-3 sm:px-4">
                {categories.map((category) => {
                  const CategoryIcon = Object.hasOwn(categoryIcons, category.icon) ? categoryIcons[category.icon as keyof typeof categoryIcons].icon : Icon
                  return <li key={category.id} className="data-row flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <Link to={`/wardrobe?category_id=${category.id}`} className="group min-w-0 flex-1 basis-32 rounded-md py-1 hover:text-accent">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <CategoryIcon size={15} className="shrink-0 text-dim" aria-hidden="true" />
                        <span className="min-w-0 text-sm font-semibold wrap-anywhere">{category.name}</span>
                        {category.is_builtin && <Badge className="px-1.5">预置</Badge>}
                        <ArrowUpRight size={13} aria-hidden="true" className="shrink-0 text-dim group-hover:text-accent" />
                      </span>
                      <span className="mt-1 block text-xs text-dim wrap-anywhere">{number(category.count)} 件 <span className="mx-1" aria-hidden="true">·</span> {money(category.total_price, currency)}</span>
                    </Link>
                    <div className="flex items-center gap-1">
                      <Tooltip label="编辑品类"><Button variant="ghost" size="icon" onClick={() => setEditor({ category })} aria-label={`编辑 ${category.name}`}>
                        <Pencil size={16} aria-hidden="true" />
                      </Button></Tooltip>
                      <Tooltip label={category.count ? '请先迁移关联衣物' : '删除品类'}>
                        <Button variant="ghost" size="icon" aria-disabled={category.count > 0} className="text-danger aria-disabled:opacity-50"
                          onClick={() => { if (!category.count) setRemoval(category) }}
                          aria-label={`删除 ${category.name}${category.count ? '，请先迁移关联衣物' : ''}`}>
                          <Trash2 size={16} aria-hidden="true" />
                        </Button>
                      </Tooltip>
                    </div>
                  </li>
                })}
              </ul>
            </Card>
          </section>
        })}
      </div>}
      {editor && <CategoryDialog category={editor.category} onClose={() => setEditor(undefined)} onSaved={() => { setEditor(undefined); reload() }} />}
      {removal && <ConfirmDialog title="删除品类？" description={`“${removal.name}”将从品类列表中永久移除。`}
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
