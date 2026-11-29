import { ArrowLeft, ArrowRight, CheckSquare, LayoutGrid, List, Plus, Search, Shirt, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { errorMessage } from '@/api/client'
import { addWear } from '@/api/garments'
import { BatchStatusDialog } from '@/components/garments/BatchStatusDialog'
import { categoryOptions } from '@/components/garments/categoryOptions'
import { GarmentCollection } from '@/components/garments/GarmentCollection'
import { GarmentDetailDialog } from '@/components/garments/GarmentDetailDialog'
import { GarmentFormDialog } from '@/components/garments/GarmentFormDialog'
import { PageHeading } from '@/components/layout/PageHeading'
import { Button, buttonClass } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Tooltip } from '@/components/ui/Tooltip'
import { seasons, seasonInfo, sorts, sortLabels, statuses, statusLabels } from '@/lib/catalog'
import { number } from '@/lib/format'
import { useApiData } from '@/lib/useApiData'
import { usePrefsStore } from '@/stores/usePrefsStore'
import { toast } from '@/stores/useToastStore'
import type { Category, Garment, GarmentPage, GarmentSort, GarmentStatus, Season, ViewMode } from '@/types/api'

const pageSize = 24
const all = 'all'
const defaultSort = 'purchase_date_desc'
const emptyCategories: Category[] = []
const emptySelection: ReadonlySet<number> = new Set()
const views = [{ id: 'gallery', label: '画廊视图', icon: LayoutGrid }, { id: 'table', label: '表格视图', icon: List }] as const

function positiveId(value: string | null) {
  return value && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : 0
}

export default function WardrobePage() {
  const [params, setParams] = useSearchParams()
  const preferences = usePrefsStore((state) => state.preferences)
  const viewValue = params.get('view')
  const view: ViewMode = viewValue === 'gallery' || viewValue === 'table' ? viewValue : preferences?.default_view ?? 'gallery'
  const q = params.get('q') ?? ''
  const [search, setSearch] = useState(q)
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(q), 230)
    return () => window.clearTimeout(timer)
  }, [q])

  const seasonValue = params.get('season') as Season | null
  const season = seasonValue && seasons.includes(seasonValue) ? seasonValue : ''
  const category = positiveId(params.get('category_id'))
  const statusValue = params.get('status') as GarmentStatus | null
  const status = statusValue && statuses.includes(statusValue) ? statusValue : ''
  const sortValue = params.get('sort') as GarmentSort | null
  const sort = sortValue && sorts.includes(sortValue) ? sortValue : defaultSort
  const page = positiveId(params.get('page')) || 1
  const detailId = positiveId(params.get('garment'))

  const filterQuery = new URLSearchParams()
  if (search.trim()) filterQuery.set('q', search.trim())
  if (season) filterQuery.set('season', season)
  if (category) filterQuery.set('category_id', String(category))
  if (status) filterQuery.set('status', status)
  filterQuery.set('sort', sort)
  const selectionScope = filterQuery.toString()
  filterQuery.set('page', String(page))
  filterQuery.set('page_size', String(pageSize))

  const wardrobe = useApiData<GarmentPage>('/garments?' + filterQuery.toString())
  const catalog = useApiData<Category[]>('/categories')
  const categories = catalog.data ?? emptyCategories
  const categoryMap = useMemo(() => new Map(categories.map((item) => [item.id, item])), [categories])
  const groupedOptions = useMemo(() => categoryOptions(categories), [categories])
  const [editor, setEditor] = useState<{ garment?: Garment }>()
  const [detailVersion, setDetailVersion] = useState(0)
  const [batch, setBatch] = useState(false)
  const [selection, setSelection] = useState<{ scope: string; ids: ReadonlySet<number> }>()
  const [pending, setPending] = useState<ReadonlySet<number>>(emptySelection)
  const pendingRef = useRef(new Set<number>())
  const selected = selection?.scope === selectionScope ? selection.ids : undefined
  const pages = wardrobe.data ? Math.max(1, Math.ceil(wardrobe.data.total / wardrobe.data.page_size)) : 1
  const hasFilters = Boolean(q || season || category || status)

  useEffect(() => {
    if (wardrobe.data && page > pages) {
      setParams((current) => {
        const next = new URLSearchParams(current)
        if (pages === 1) next.delete('page')
        else next.set('page', String(pages))
        return next
      }, { replace: true, preventScrollReset: true })
    }
  }, [wardrobe.data, page, pages, setParams])

  function update(key: string, value: string, filter = false, replace = false) {
    if (filter) setSelection(undefined)
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    if (filter) next.delete('page')
    setParams(next, { replace, preventScrollReset: true })
  }

  function clearFilters() {
    const next = new URLSearchParams(params)
    for (const key of ['q', 'season', 'category_id', 'status', 'page']) next.delete(key)
    setSearch('')
    setSelection(undefined)
    setParams(next, { preventScrollReset: true })
  }

  function detailHref(id: number) {
    const next = new URLSearchParams(params)
    next.set('garment', String(id))
    return '/wardrobe?' + next.toString()
  }

  function refresh() {
    wardrobe.reload()
    catalog.reload()
  }

  async function wear(garment: Garment) {
    if (pendingRef.current.has(garment.id)) return
    pendingRef.current.add(garment.id)
    setPending(new Set(pendingRef.current))
    try {
      await addWear(garment.id)
      wardrobe.reload()
      if (detailId === garment.id) setDetailVersion((version) => version + 1)
      toast(`已记录“${garment.name}”的一次穿着`)
    } catch (error) {
      toast(errorMessage(error), 'error')
    } finally {
      pendingRef.current.delete(garment.id)
      setPending(new Set(pendingRef.current))
    }
  }

  const items = wardrobe.data?.items ?? []
  const allOnPage = items.length > 0 && Boolean(selected && items.every((item) => selected.has(item.id)))

  function toggleSelection(ids: number[], remove: boolean) {
    const next = new Set(selected)
    for (const id of ids) {
      if (remove) next.delete(id)
      else next.add(id)
    }
    setSelection({ scope: selectionScope, ids: next })
  }

  return (
    <>
      <PageHeading title="我的衣橱" description="查找衣物、管理状态，随手记录每一次穿着。">
        <Button variant="primary" onClick={() => setEditor({})} disabled={catalog.loading || !categories.length}>
          <Plus size={18} aria-hidden="true" />添加衣物
        </Button>
      </PageHeading>
      {catalog.error && <Card className="mb-4"><ErrorState message={catalog.error} retry={catalog.reload} /></Card>}
      {!catalog.loading && !catalog.error && categories.length === 0 && (
        <Card className="mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm text-dim">衣橱需要至少一个品类才能添加衣物。</p>
          <Link to="/categories" className={buttonClass()}>管理品类</Link>
        </Card>
      )}
      <Card className="mb-5 space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 basis-full sm:min-w-56 sm:flex-1 sm:basis-0">
            <Search size={17} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-dim" />
            <Input type="search" name="q" aria-label="搜索衣物" placeholder="搜索名称、品牌或颜色…" value={q}
              onChange={(event) => update('q', event.target.value, true, true)} className="pl-9" />
          </div>
          <div role="group" aria-label="衣橱视图" className="flex gap-0.5 rounded-lg border border-line bg-canvas p-0.5">
            {views.map(({ id, label, icon: Icon }) => <Tooltip key={id} label={label}>
              <button type="button" className="choice px-2.5" aria-pressed={view === id} aria-label={label} onClick={() => update('view', id)}>
                <Icon size={17} aria-hidden="true" />
              </button>
            </Tooltip>)}
          </div>
          <Button aria-pressed={selected !== undefined} onClick={() => setSelection(selected ? undefined : { scope: selectionScope, ids: emptySelection })}
            className="aria-pressed:border-accent aria-pressed:bg-mark aria-pressed:text-accent">
            <CheckSquare size={16} aria-hidden="true" />批量选择
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1" role="group" aria-label="按季节筛选">
            <button type="button" aria-pressed={!season} onClick={() => update('season', '', true)} className="choice rounded-full px-2.5">全部</button>
            {seasons.map((key) => {
              const { icon: Icon, short, name } = seasonInfo[key]
              return <button type="button" aria-label={name} key={key} aria-pressed={season === key} onClick={() => update('season', key, true)} className="choice rounded-full px-2.5">
                <Icon size={14} aria-hidden="true" />{short}
              </button>
            })}
          </div>
          <div className="grid min-w-0 flex-1 basis-full grid-cols-2 gap-2 min-[390px]:grid-cols-3 min-[390px]:max-sm:[&>button]:gap-1 min-[390px]:max-sm:[&>button]:px-2 min-[390px]:max-sm:[&>button]:text-sm sm:flex sm:flex-wrap sm:justify-end lg:basis-auto">
            <Select label="按品类筛选" value={category ? String(category) : all} onChange={(value) => update('category_id', value === all ? '' : value, true)}
              options={[{ value: all, label: '全部品类' }, ...groupedOptions]} className="sm:w-36" />
            <Select label="按状态筛选" value={status || all} onChange={(value) => update('status', value === all ? '' : value, true)}
              options={[{ value: all, label: '全部状态' }, ...statuses.map((value) => ({ value, label: statusLabels[value] }))]} className="sm:w-36" />
            <Select label="衣物排序" value={sort} onChange={(value) => update('sort', value === defaultSort ? '' : value, true)}
              options={sorts.map((value) => ({ value, label: sortLabels[value] }))} className="col-span-2 min-[390px]:col-span-1 sm:w-44" />
          </div>
        </div>
      </Card>
      {selected && <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-mark px-3 py-2">
        <p role="status" className="mr-auto text-sm font-semibold text-accent">已选 {number(selected.size)} 件</p>
        <Button size="small" disabled={!items.length} onClick={() => toggleSelection(items.map((item) => item.id), allOnPage)}>
          {allOnPage ? '取消本页全选' : '全选本页'}
        </Button>
        <Button size="small" variant="primary" disabled={!selected.size} onClick={() => setBatch(true)}>更改状态</Button>
      </div>}
      <div className="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-sm text-dim">
          {wardrobe.loading && !wardrobe.data ? '正在查找衣物…' : wardrobe.data ? `共 ${number(wardrobe.data.total)} 件衣物` : '衣物清单'}
        </p>
        {hasFilters && <Button variant="ghost" size="small" onClick={clearFilters}><X size={15} aria-hidden="true" />清空筛选</Button>}
      </div>
      {wardrobe.error && <Card className="mb-4"><ErrorState message={wardrobe.error} retry={wardrobe.reload} /></Card>}
      {!wardrobe.data && wardrobe.loading && <Card><LoadingState /></Card>}
      {wardrobe.data && (items.length ? <GarmentCollection items={items} categories={categoryMap} view={view}
        currency={preferences?.currency_symbol ?? '¥'} detailHref={detailHref} wear={(item) => void wear(item)}
        pending={pending} selected={selected} toggle={selected && ((id) => toggleSelection([id], selected.has(id)))} />
        : page <= pages && <Card><EmptyState title={hasFilters ? '没有符合条件的衣物' : '衣橱还是空的'} icon={Shirt}
            description={hasFilters ? '试试缩短关键词或清空筛选。' : '添加第一件衣物，就可以开始记录穿着。'}>
            {hasFilters ? <Button onClick={clearFilters}>清空筛选</Button>
              : categories.length > 0 && <Button variant="primary" onClick={() => setEditor({})}>添加衣物</Button>}
          </EmptyState></Card>)}
      {wardrobe.data && pages > 1 && <nav aria-label="衣橱分页" className="mt-5 flex flex-wrap items-center justify-end gap-2">
        <Button size="small" disabled={page <= 1} onClick={() => update('page', page === 2 ? '' : String(page - 1))}><ArrowLeft size={15} aria-hidden="true" />上一页</Button>
        <span className="px-1 text-sm text-dim">第 {number(page)} / {number(pages)} 页</span>
        <Button size="small" disabled={page >= pages} onClick={() => update('page', String(page + 1))}>下一页<ArrowRight size={15} aria-hidden="true" /></Button>
      </nav>}

      {detailId > 0 && <GarmentDetailDialog key={detailId} id={detailId} revision={detailVersion} categories={categories}
        onClose={() => update('garment', '', false, true)} onEdit={(garment) => setEditor({ garment })} onChanged={refresh}
        onDeleted={() => { refresh(); update('garment', '', false, true) }} />}
      {editor && <GarmentFormDialog garment={editor.garment} categories={categories} onChanged={refresh} onClose={() => setEditor(undefined)}
        onSaved={(garment) => {
          setEditor(undefined)
          if (detailId === garment.id) setDetailVersion((version) => version + 1)
          else update('garment', String(garment.id))
          refresh()
        }} />}
      {batch && selected && <BatchStatusDialog selected={selected} onClose={() => setBatch(false)} onSaved={() => {
        setBatch(false)
        setSelection(undefined)
        refresh()
      }} />}
    </>
  )
}
