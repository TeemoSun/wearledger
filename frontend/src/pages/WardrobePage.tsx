import { ArrowLeft, ArrowRight, CheckSquare, LayoutGrid, List, Plus, Search, Shirt, X } from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { errorMessage } from '@/api/client'
import { addWear } from '@/api/garments'
import { categoryOptions } from '@/components/garments/categoryOptions'
import { GarmentCollection } from '@/components/garments/GarmentCollection'
import { PageHeading } from '@/components/layout/PageHeading'
import { Button, buttonClass } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Card } from '@/components/ui/Card'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Tooltip } from '@/components/ui/Tooltip'
import { seasons, seasonInfo, sorts, sortLabels, statuses, statusLabels } from '@/lib/catalog'
import { number } from '@/lib/format'
import { useCategories } from '@/lib/useCategories'
import { useDraftProtection, useDraftState } from '@/lib/useUnsavedChanges'
import { useApiData } from '@/lib/useApiData'
import { usePrefsStore } from '@/stores/usePrefsStore'
import { toast } from '@/stores/useToastStore'
import type { Category, Garment, GarmentPage, GarmentSort, GarmentStatus, Season, ViewMode } from '@/types/api'

const loadBatchStatusDialog = () => import('@/components/garments/BatchStatusDialog')
const BatchStatusDialog = lazy(loadBatchStatusDialog)

const loadGarmentDetailDialog = () => import('@/components/garments/GarmentDetailDialog')
const GarmentDetailDialog = lazy(loadGarmentDetailDialog)

const loadGarmentFormDialog = () => import('@/components/garments/GarmentFormDialog')
const GarmentFormDialog = lazy(loadGarmentFormDialog)

const pageSize = 24
const all = 'all'
const defaultSort = 'purchase_date_desc'
const emptyCategories: Category[] = []
const emptyPending: ReadonlySet<number> = new Set()
const emptySelection: ReadonlyMap<number, Garment> = new Map()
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

  const wardrobe = useApiData<GarmentPage>('/garments?' + filterQuery.toString(), 0, 'previous-query')
  const catalog = useCategories()
  const updating = q.trim() !== search.trim() || wardrobe.loading
  const stale = updating || wardrobe.stale
  const currency = preferences?.currency_symbol ?? '¥'
  const categories = catalog.data ?? emptyCategories
  const categoryMap = useMemo(() => new Map(categories.map((item) => [item.id, item])), [categories])
  const groupedOptions = useMemo(() => categoryOptions(categories), [categories])
  const [editor, setEditor] = useState<{ garment?: Garment }>()
  const formDraft = useDraftState()
  const detailDraft = useDraftState()
  const batchDraft = useDraftState()
  const busy = formDraft.busy || detailDraft.busy || batchDraft.busy
  const protection = useDraftProtection(({ currentLocation, nextLocation }) => {
    const active = [formDraft, detailDraft, batchDraft].some(({ current }) => current.current.dirty || current.current.busy)
    return active && (currentLocation.pathname !== nextLocation.pathname
      || detailId !== positiveId(new URLSearchParams(nextLocation.search).get('garment')))
  }, busy || formDraft.dirty || detailDraft.dirty, busy, () => {
    formDraft.clear()
    detailDraft.clear()
    setEditor(undefined)
  })
  const [detailVersion, setDetailVersion] = useState(0)
  const [batch, setBatch] = useState<Garment[]>()
  const [selection, setSelection] = useState<{ scope: string; items: ReadonlyMap<number, Garment> }>()
  const [pending, setPending] = useState<ReadonlySet<number>>(emptyPending)
  const pendingRef = useRef(new Set<number>())
  const selected = selection?.scope === selectionScope ? selection.items : undefined
  const pages = wardrobe.data ? Math.max(1, Math.ceil(wardrobe.data.total / wardrobe.data.page_size)) : 1
  const hasFilters = Boolean(q || season || category || status)

  useEffect(() => {
    if (!stale && wardrobe.data && page > pages) {
      setParams((current) => {
        const next = new URLSearchParams(current)
        if (pages === 1) next.delete('page')
        else next.set('page', String(pages))
        return next
      }, { replace: true, preventScrollReset: true })
    }
  }, [wardrobe.data, stale, page, pages, setParams])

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

  function closeEditor() {
    formDraft.clear()
    setEditor(undefined)
  }

  function closeDetail() {
    detailDraft.clear()
    update('garment', '', false, true)
  }

  function openBatch() {
    if (stale || !selected?.size) return
    const current = new Map(items.map((item) => [item.id, item]))
    setBatch(Array.from(selected.values(), (item) => current.get(item.id) ?? item))
  }

  async function wear(garment: Garment) {
    if (stale || pendingRef.current.has(garment.id)) return
    pendingRef.current.add(garment.id)
    setPending(new Set(pendingRef.current))
    try {
      await addWear(garment.id)
      wardrobe.reload()
      if (detailId === garment.id) setDetailVersion((version) => version + 1)
      toast('已记录一次穿着')
    } catch (error) {
      toast(errorMessage(error), 'error')
    } finally {
      pendingRef.current.delete(garment.id)
      setPending(new Set(pendingRef.current))
    }
  }

  const items = wardrobe.data?.items ?? []
  const allOnPage = items.length > 0 && Boolean(selected && items.every((item) => selected.has(item.id)))

  function toggleSelection(garments: Garment[], remove: boolean) {
    if (stale) return
    const next = new Map(selected)
    for (const item of garments) {
      if (remove) next.delete(item.id)
      else next.set(item.id, item)
    }
    setSelection({ scope: selectionScope, items: next })
  }

  return (
    <>
      <PageHeading title="我的衣橱" description="查找衣物、管理状态，随手记录每一次穿着。">
        <Button variant="primary" onClick={() => setEditor({})} onFocus={() => void loadGarmentFormDialog()} onPointerEnter={() => void loadGarmentFormDialog()} disabled={!categories.length}>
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
          <Button aria-pressed={selected !== undefined} disabled={stale && !selected} onClick={() => setSelection(selected ? undefined : { scope: selectionScope, items: emptySelection })}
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
          <div className="grid min-w-0 flex-1 basis-full grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end lg:basis-auto">
            <Select label="按品类筛选" value={category ? String(category) : all} onChange={(value) => update('category_id', value === all ? '' : value, true)}
              options={[{ value: all, label: '全部品类' }, ...groupedOptions]} className="sm:w-36" />
            <Select label="按状态筛选" value={status || all} onChange={(value) => update('status', value === all ? '' : value, true)}
              options={[{ value: all, label: '全部状态' }, ...statuses.map((value) => ({ value, label: statusLabels[value] }))]} className="sm:w-36" />
            <Select label="衣物排序" value={sort} onChange={(value) => update('sort', value === defaultSort ? '' : value, true)}
              options={sorts.map((value) => ({ value, label: sortLabels[value] }))} className="col-span-2 sm:w-44" />
          </div>
        </div>
      </Card>
      {selected && <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-mark px-3 py-2">
        <p role="status" className="mr-auto text-sm font-semibold text-accent">已选 {number(selected.size)} 件</p>
        <Button size="small" disabled={stale || !items.length} onClick={() => toggleSelection(items, allOnPage)}>
          {allOnPage ? '取消本页全选' : '全选本页'}
        </Button>
        <Button size="small" variant="primary" disabled={stale || !selected.size} onClick={openBatch}>更改状态</Button>
      </div>}
      <div className="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-sm text-dim">
          {updating ? wardrobe.data ? '正在更新结果…' : '正在查找衣物…' : wardrobe.data && !stale ? `共 ${number(wardrobe.data.total)} 件衣物` : '衣物清单'}
        </p>
        {hasFilters && (items.length > 0 || stale || !wardrobe.data) && <Button variant="ghost" size="small" onClick={clearFilters}><X size={15} aria-hidden="true" />清空筛选</Button>}
      </div>
      {wardrobe.error && <Card className="mb-4"><ErrorState message={wardrobe.error} retry={wardrobe.reload} /></Card>}
      {wardrobe.data && (items.length ? <GarmentCollection items={items} categories={categoryMap} view={view}
        currency={currency} detailHref={detailHref} wear={(item) => void wear(item)}
        pending={pending} wearDisabled={stale} preloadDetail={loadGarmentDetailDialog}
        selection={selected && {
          selected, disabled: stale,
          toggle: (item) => toggleSelection([item], selected.has(item.id)),
        }} />
        : !stale && page <= pages && <Card><EmptyState title={hasFilters ? '没有符合条件的衣物' : '衣橱还是空的'} icon={Shirt}
            description={hasFilters ? '试试缩短关键词或清空筛选。' : '添加第一件衣物，就可以开始记录穿着。'}>
            {hasFilters ? <Button onClick={clearFilters}>清空筛选</Button>
              : categories.length > 0 && <Button variant="primary" onClick={() => setEditor({})}>添加衣物</Button>}
          </EmptyState></Card>)}
      {wardrobe.data && pages > 1 && <nav aria-label="衣橱分页" className="mt-5 flex flex-wrap items-center justify-end gap-2">
        <Button size="small" disabled={stale || page <= 1} onClick={() => update('page', page === 2 ? '' : String(page - 1))}><ArrowLeft size={15} aria-hidden="true" />上一页</Button>
        <span className="px-1 text-sm text-dim">第 {number(wardrobe.data.page)} / {number(pages)} 页</span>
        <Button size="small" disabled={stale || page >= pages} onClick={() => update('page', String(page + 1))}>下一页<ArrowRight size={15} aria-hidden="true" /></Button>
      </nav>}

      <Suspense fallback={<LoadingState label="正在打开衣物窗口…" />}>
        {detailId > 0 && <GarmentDetailDialog key={detailId} id={detailId} revision={detailVersion} categories={categories} draft={detailDraft}
          onClose={() => protection.requestClose(detailDraft, closeDetail)}
          onEdit={(garment, discard) => protection.requestClose(detailDraft, () => {
            discard()
            detailDraft.clear()
            setEditor({ garment })
          })}
          onChanged={wardrobe.reload}
          onDeleted={() => { refresh(); closeDetail() }} />}
      </Suspense>
      <Suspense fallback={null}>
        {editor && <GarmentFormDialog garment={editor.garment} categories={categories} draft={formDraft}
          onChanged={(categoriesChanged) => { if (categoriesChanged) refresh(); else wardrobe.reload() }}
          onClose={() => protection.requestClose(formDraft, closeEditor)}
          onSaved={(garment) => {
            closeEditor()
            if (detailId === garment.id) setDetailVersion((version) => version + 1)
            else update('garment', String(garment.id))
            wardrobe.reload()
          }} />}
      </Suspense>
      <Suspense fallback={null}>
        {batch && <BatchStatusDialog selected={batch} currency={currency} draft={batchDraft} onClose={() => setBatch(undefined)}
          onConflict={() => { setSelection(undefined); wardrobe.reload() }}
          onSaved={() => {
            setBatch(undefined)
            setSelection(undefined)
            wardrobe.reload()
          }} />}
      </Suspense>
      {protection.confirmation && <ConfirmDialog {...protection.confirmation} />}
    </>
  )
}
