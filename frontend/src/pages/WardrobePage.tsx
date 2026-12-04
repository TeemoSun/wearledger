import { ArrowLeft, ArrowRight, CheckSquare, LayoutGrid, List, LoaderCircle, Plus, Search, Shirt, Sparkles, X } from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { aiJobsPath, deleteAIJob, retryAIJob, uploadAIJob, type AIJob, type AIJobs } from '@/api/ai'
import { api, errorMessage } from '@/api/client'
import { addWear } from '@/api/garments'
import { categoryOptions } from '@/components/garments/categoryOptions'
import { ImagePicker } from '@/components/garments/ImagePicker'
import { GarmentCollection } from '@/components/garments/GarmentCollection'
import { WardrobeFilterSheet } from '@/components/garments/WardrobeFilterSheet'
import { PageHeading } from '@/components/layout/PageHeading'
import { Button, buttonClass } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Card } from '@/components/ui/Card'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { Tooltip } from '@/components/ui/Tooltip'
import { defaultSort, seasons, seasonInfo, sorts, sortLabels, statuses, statusLabels } from '@/lib/catalog'
import { cn } from '@/lib/cn'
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
const emptyCategories: Category[] = []
const emptyPending: ReadonlySet<number> = new Set()
const hasRunningJobs = (data: AIJobs) => data.jobs.some((item) => item.status === 'queued' || item.status === 'running')
const emptyJobs: AIJob[] = []
const headingAction = 'whitespace-nowrap'
const headingSecondary = 'min-w-11 px-2.5 text-accent sm:px-3.5'
const aiActionLabel = <span>AI 录入</span>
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
  const mobileSearch = useRef<HTMLInputElement>(null)
  const desktopSearch = useRef<HTMLInputElement>(null)
  // F14: "/" focuses search (any layout) — the one shortcut this page's power users need most.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      const typing = target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      if (event.key === '/' && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault()
        const field = window.matchMedia('(min-width: 840px)').matches ? desktopSearch.current : mobileSearch.current
        field?.focus({ preventScroll: true })
        field?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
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
  const { data: jobData, error: jobError, reload: reloadJobs } = useApiData<AIJobs>(aiJobsPath, 0, 'same-query', hasRunningJobs)
  const [localJobs, setLocalJobs] = useState<{ snapshot?: AIJobs; jobs: AIJob[] }>()
  const [removedJobs, setRemovedJobs] = useState<ReadonlySet<number>>(emptyPending)
  const [jobToRemove, setJobToRemove] = useState<AIJob>()
  const [uploading, setUploading] = useState(false)
  const uploadSlot = useRef(false)
  const [retryUpload, setRetryUpload] = useState<{ file: File; key: string }>()
  const retrySlot = useRef(new Set<number>())
  const [retrying, setRetrying] = useState<ReadonlySet<number>>(emptyPending)
  const updating = q.trim() !== search.trim() || wardrobe.loading
  const stale = updating || wardrobe.stale
  const currency = preferences?.currency_symbol ?? '¥'
  const categories = catalog.data ?? emptyCategories
  const categoryMap = useMemo(() => new Map(categories.map((item) => [item.id, item])), [categories])
  const categoryFilterOptions = useMemo(() => [{ value: all, label: '全部品类' }, ...categoryOptions(categories)], [categories])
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
  const activeChips = [
    ...(season ? [{ key: 'season', label: seasonInfo[season].short }] : []),
    ...(category ? [{ key: 'category_id', label: `品类：${categoryMap.get(category)?.name ?? category}` }] : []),
    ...(status ? [{ key: 'status', label: `状态：${statusLabels[status]}` }] : []),
    ...(sort !== defaultSort ? [{ key: 'sort', label: `排序：${sortLabels[sort]}` }] : []),
  ]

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
    // A second filter can be pressed before React renders the first URL change.
    const next = new URLSearchParams(window.location.search)
    if (value) next.set(key, value)
    else next.delete(key)
    if (filter) next.delete('page')
    setParams(next, { replace, preventScrollReset: true })
  }

  function clearFilters() {
    const next = new URLSearchParams(window.location.search)
    for (const key of ['q', 'season', 'category_id', 'status', 'page']) next.delete(key)
    setSearch('')
    setSelection(undefined)
    setParams(next, { preventScrollReset: true })
  }

  function resetSheetFilters() {
    const next = new URLSearchParams(window.location.search)
    for (const key of ['season', 'category_id', 'status', 'sort', 'page']) next.delete(key)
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
      const result = await addWear(garment.id)
      wardrobe.reload()
      if (detailId === garment.id) setDetailVersion((version) => version + 1)
      // F18: accidental taps undo in place — the wear-log id from the response lets us
      // call the same DELETE the detail dialog uses, no detour needed.
      const logId = result.wear_log?.id
      toast('已记录一次穿着', logId ? {
        action: {
          label: '撤回',
          onClick: () => {
            void removeWear(garment.id, logId)
          },
        },
      } : undefined)
    } catch (error) {
      toast(errorMessage(error), 'error')
    } finally {
      pendingRef.current.delete(garment.id)
      setPending(new Set(pendingRef.current))
    }
  }

  async function removeWear(garmentId: number, logId: number) {
    try {
      await api<void>(`/garments/${garmentId}/wear/${logId}`, { method: 'DELETE' })
      toast('已撤回穿着记录')
    } catch (error) {
      toast(errorMessage(error), 'error')
    } finally {
      wardrobe.reload()
      if (detailId === garmentId) setDetailVersion((version) => version + 1)
    }
  }

  function updateAIJob(job: AIJob) {
    setLocalJobs((current) => ({
      snapshot: jobData,
      jobs: [job, ...(current?.snapshot === jobData ? current?.jobs ?? [] : []).filter((item) => item.id !== job.id)],
    }))
    reloadJobs()
  }

  async function submitAIPhoto(file: File, requestKey?: string) {
    if (uploadSlot.current) return
    const key = requestKey ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (part) => part.toString(16).padStart(2, '0')).join('')
    uploadSlot.current = true
    setUploading(true)
    try {
      const job = await uploadAIJob(file, key)
      setRetryUpload(undefined)
      updateAIJob(job)
      // F23: keep the user's filters and page. The intake card surfaces at the top of the
      // unfiltered first page; from a filtered/deep-page view we no longer yank context away.
      const hidden = page !== 1 || hasFilters
      toast(hidden ? '照片已上传，录入完成后可在衣橱首页查看' : '照片已上传，正在自动录入')
    } catch (error) {
      setRetryUpload({ file, key })
      toast(errorMessage(error), 'error')
    } finally {
      uploadSlot.current = false
      setUploading(false)
    }
  }

  async function retryJob(job: AIJob) {
    if (retrySlot.current.has(job.id)) return
    retrySlot.current.add(job.id)
    setRetrying(new Set(retrySlot.current))
    try {
      updateAIJob(await retryAIJob(job.id))
    } catch (error) {
      toast(errorMessage(error), 'error')
      reloadJobs()
    } finally {
      retrySlot.current.delete(job.id)
      setRetrying(new Set(retrySlot.current))
    }
  }

  async function removeJob(job: AIJob) {
    try {
      await deleteAIJob(job.id)
      setRemovedJobs((current) => new Set(current).add(job.id))
      toast('已移除失败的录入任务')
    } finally {
      reloadJobs()
    }
  }

  const items = wardrobe.data?.items ?? []
  const currentIdSet = new Set(items.map((item) => item.id))
  const jobs = new Map((jobData?.jobs ?? emptyJobs).map((job) => [job.id, job]))
  if (localJobs && localJobs.snapshot === jobData) {
    for (const job of localJobs.jobs) {
      if (job.status !== 'done' || !jobs.has(job.id)) jobs.set(job.id, job)
    }
  }
  for (const id of removedJobs) jobs.delete(id)
  const allJobs = Array.from(jobs.values())
  const runningJobs = allJobs.filter((job) => job.status === 'queued' || job.status === 'running').length
  const currentGarmentIDs = new Set(items.map((item) => item.id))
  const displayJobs = page === 1 && !hasFilters && sort === defaultSort
    ? allJobs.filter((job) => job.status !== 'done' || (job.garment_id !== undefined && currentGarmentIDs.has(job.garment_id)))
      .sort((left, right) => right.id - left.id)
    : emptyJobs
  const doneKey = (jobData?.jobs ?? emptyJobs).filter((job) => job.status === 'done').map((job) => job.id).join(',')
  const reloadWardrobe = wardrobe.reload
  const reloadCatalog = catalog.reload
  useEffect(() => {
    if (doneKey) {
      reloadWardrobe()
      reloadCatalog()
    }
  }, [doneKey, reloadWardrobe, reloadCatalog])
  useEffect(() => {
    function refreshOnReturn() {
      if (document.visibilityState === 'visible') reloadJobs()
    }
    document.addEventListener('visibilitychange', refreshOnReturn)
    return () => document.removeEventListener('visibilitychange', refreshOnReturn)
  }, [reloadJobs])

  const allOnPage = items.length > 0 && Boolean(selected && items.every((item) => selected.has(item.id)))
  // F4 honesty: how many of the selected items are NOT visible on the current page.
  const offPageSelection = selected ? Array.from(selected.keys()).filter((id) => !currentIdSet.has(id)).length : 0

  function toggleSelection(garments: Garment[], remove: boolean) {
    if (stale) return
    const next = new Map(selected)
    for (const item of garments) {
      if (remove) next.delete(item.id)
      else next.set(item.id, item)
    }
    setSelection({ scope: selectionScope, items: next })
  }

  function toggleBatchMode() {
    setSelection(selected ? undefined : { scope: selectionScope, items: emptySelection })
  }

  const viewButtons = views.map(({ id, label, icon: Icon }) => <Tooltip key={id} label={label}>
    <button type="button" className="choice px-2.5 max-sm:size-11" aria-pressed={view === id} aria-label={label} onClick={() => update('view', id)}>
      <Icon size={17} aria-hidden="true" />
    </button>
  </Tooltip>)
  const batchButtonClass = 'aria-pressed:border-accent aria-pressed:bg-mark aria-pressed:text-accent-ink'

  return (
    <>
      <PageHeading title="衣橱">
        <Button variant="primary" onClick={() => setEditor({})} onFocus={() => void loadGarmentFormDialog()} onPointerEnter={() => void loadGarmentFormDialog()}
          disabled={!categories.length} className={headingAction}>
          <Plus size={17} className="shrink-0" aria-hidden="true" />添加衣物
        </Button>
        {jobData?.available && jobData.configured ? (
          <ImagePicker file={null} disabled={uploading || !categories.length}
            onChange={(file) => { if (file) void submitAIPhoto(file) }}
            onError={(message) => toast(message, 'error')}
            trigger={(open, expanded) => <Button variant="ghost" className={cn(headingAction, headingSecondary)} onClick={open}
              aria-label="AI 录入衣物" aria-haspopup="dialog" aria-expanded={expanded} disabled={!categories.length} busy={uploading}>
              {!uploading && <Sparkles size={17} className="shrink-0" aria-hidden="true" />}{aiActionLabel}
            </Button>} />
        ) : jobData ? (
          <Link to="/settings#ai-settings" aria-label="AI 录入衣物" className={cn(buttonClass('ghost'), headingAction, headingSecondary)}>
            <Sparkles size={17} className="shrink-0" aria-hidden="true" />{aiActionLabel}
          </Link>
        ) : (
          <Button variant="ghost" className={cn(headingAction, headingSecondary)} disabled={!jobError} onClick={reloadJobs} aria-label="AI 录入衣物">
            <Sparkles size={17} aria-hidden="true" />{aiActionLabel}
          </Button>
        )}
      </PageHeading>
      {retryUpload && <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2">
        <p role="status" className="mr-auto text-sm text-dim">照片未能上传</p>
        <Button size="small" variant="secondary" busy={uploading} onClick={() => void submitAIPhoto(retryUpload.file, retryUpload.key)}>重试上传</Button>
        <Button size="small" variant="ghost" disabled={uploading} onClick={() => setRetryUpload(undefined)}>取消</Button>
      </div>}
      {catalog.error && <Card className="mb-4"><ErrorState message={catalog.error} retry={catalog.reload} /></Card>}
      {!catalog.loading && !catalog.error && categories.length === 0 && (
        <Card className="mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm text-dim">衣橱需要至少一个品类才能添加衣物。</p>
          <Link to="/categories" className={buttonClass()}>管理品类</Link>
        </Card>
      )}
      <div className="mb-3 hidden border-b border-line pb-3 nav:block">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={17} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-dim" />
            <Input ref={desktopSearch} type="search" name="q" aria-label="搜索衣物" placeholder="搜索名称、品牌或颜色…（按 / 聚焦）" value={q}
              onChange={(event) => update('q', event.target.value, true, true)} className="bg-rail/60 pl-9 focus:bg-panel" />
          </div>
          <div role="group" aria-label="衣橱视图" className="flex gap-0.5 rounded-lg bg-rail p-0.5">
            {viewButtons}
          </div>
          <Button variant="ghost" aria-pressed={selected !== undefined} disabled={stale && !selected} onClick={toggleBatchMode} className={batchButtonClass}>
            <CheckSquare size={16} aria-hidden="true" />批量选择
          </Button>
          {/* F3/F21: the desktop filter row no longer hosts 8 controls. Season/category/status/
              sort live in the same drawer the phone uses; this row stays scannable. */}
          <WardrobeFilterSheet season={season} category={category} status={status} sort={sort} activeCount={activeChips.length}
            categoryOptions={categoryFilterOptions} total={stale || wardrobe.error ? undefined : wardrobe.data?.total}
            onChange={(key, value) => update(key, key === 'sort' && value === defaultSort ? '' : value, true)}
            onReset={resetSheetFilters} />
        </div>
      </div>
      <div className="flex items-center gap-2 nav:hidden">
        <div className="relative min-w-0 flex-1">
          <Search size={17} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-dim" />
          <Input ref={mobileSearch} type="search" name="q" aria-label="搜索衣物" placeholder="搜索衣物…" value={q}
            onChange={(event) => update('q', event.target.value, true, true)}
            className={cn('h-11 bg-rail/60 pl-9 focus:bg-panel [&::-webkit-search-cancel-button]:hidden', q && 'pr-11')} />
          {q && <Button variant="ghost" size="icon" aria-label="清空搜索" className="absolute inset-y-0 right-0 size-11 rounded-xl"
            onClick={() => {
              mobileSearch.current?.focus({ preventScroll: true })
              setSearch('')
              update('q', '', true, true)
            }}><X size={17} aria-hidden="true" /></Button>}
        </div>
        <WardrobeFilterSheet season={season} category={category} status={status} sort={sort} activeCount={activeChips.length}
          categoryOptions={categoryFilterOptions} total={stale || wardrobe.error ? undefined : wardrobe.data?.total}
          onChange={(key, value) => update(key, key === 'sort' && value === defaultSort ? '' : value, true)}
          onReset={resetSheetFilters} />
      </div>
      <div className="mt-2 mb-2.5 flex items-center justify-between gap-2 sm:mt-0 sm:mb-3 sm:min-h-7">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1">
          <p role="status" className="flex items-center gap-1.5 text-sm whitespace-nowrap text-dim max-sm:text-xs">
            {updating && <LoaderCircle size={13} aria-hidden="true" className="motion-safe:animate-spin" />}
            {updating ? wardrobe.data ? <>正在更新<span className="hidden nav:inline">结果</span>…</> : '正在查找衣物…'
              : wardrobe.data && !stale ? <>共 {number(wardrobe.data.total)} 件<span className="hidden nav:inline">衣物</span></> : '衣物清单'}
          </p>
          {runningJobs > 0 && <span className="text-xs text-dim" role="status">· {number(runningJobs)} 件自动处理中</span>}
          {/* R1: desktop keeps the active filters visible — the drawer button only shows a
              count, so the summary chips render inline here (the phone renders them below). */}
          {activeChips.map(({ key, label }) => <button key={key} type="button" aria-label={`移除${label}`} title={`移除${label}`}
            className="hidden max-w-44 shrink-0 items-center gap-1 rounded-full border border-accent/40 bg-mark px-2 py-0.5 text-xs/4 font-medium text-accent-ink hover:border-accent nav:inline-flex"
            onClick={() => update(key, '', true)}>
            <span className="truncate">{label}</span><X size={12} className="shrink-0" aria-hidden="true" />
          </button>)}
        </div>
        {/* Phones have no desktop filter card, so the view switch and batch toggle live here for them only. */}
        <div className="flex shrink-0 items-center gap-1.5 nav:hidden">
          <div role="group" aria-label="衣橱视图" className="flex gap-0.5 rounded-lg bg-rail">
            {viewButtons}
          </div>
          <Button variant="ghost" aria-label="批量选择" aria-pressed={selected !== undefined} disabled={stale && !selected} onClick={toggleBatchMode}
            className={cn('h-11 gap-1.5 px-2.5 text-xs', batchButtonClass)}>
            <CheckSquare size={16} aria-hidden="true" />批量
          </Button>
        </div>
        {hasFilters && (items.length > 0 || stale || !wardrobe.data) && <Button variant="ghost" size="small" onClick={clearFilters} className="hidden nav:inline-flex">
          <X size={15} aria-hidden="true" />清空筛选
        </Button>}
      </div>
      {activeChips.length > 0 && <div className="mb-2 flex items-center gap-1.5 nav:hidden">
        <div role="group" aria-label="已选筛选与排序" className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto px-1">
          {activeChips.map(({ key, label }) => <button key={key} type="button" aria-label={`移除${label}`} title={label}
            className="touch-target flex min-h-11 max-w-full shrink-0 items-center gap-1.5 rounded-full border border-accent/40 bg-mark px-3 text-xs font-medium text-accent-ink focus-visible:outline-offset-[-3px]"
            onClick={() => update(key, '', true)}>
            <span className="truncate">{label}</span><X size={13} className="shrink-0" aria-hidden="true" />
          </button>)}
        </div>
        <Button variant="ghost" size="small" aria-label="清空筛选与排序" onClick={resetSheetFilters} className="shrink-0 text-xs">清空</Button>
      </div>}
      {selected && <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-accent/30 bg-mark px-3 py-2">
        <p role="status" className="mr-auto text-sm font-semibold text-accent-ink">已选 {number(selected.size)} 件{offPageSelection > 0 && <span className="ml-1 font-normal">（含其他页 {number(offPageSelection)} 件，仅支持更改状态）</span>}</p>
        <Button size="small" disabled={stale || !items.length} onClick={() => toggleSelection(items, allOnPage)}>
          {allOnPage ? '取消本页全选' : '全选本页'}
        </Button>
        <Button size="small" variant="primary" disabled={stale || !selected.size} onClick={openBatch}>更改状态</Button>
      </div>}
      {wardrobe.error && <Card className="mb-4"><ErrorState message={wardrobe.error} retry={wardrobe.reload} /></Card>}
      {(displayJobs.length > 0 || wardrobe.data) && (items.length || displayJobs.length ? <GarmentCollection items={items} categories={categoryMap} view={view}
        aiJobs={displayJobs} retryingJobs={retrying} onRetryJob={(job) => void retryJob(job)} onRemoveJob={setJobToRemove}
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
          onDeleted={() => { refresh(); reloadJobs(); closeDetail() }} />}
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
      {jobToRemove && <ConfirmDialog title="移除失败的录入任务？" description="这次上传的照片将一起删除。"
        action="移除任务" onClose={() => setJobToRemove(undefined)} onConfirm={() => removeJob(jobToRemove)} />}
      {protection.confirmation && <ConfirmDialog {...protection.confirmation} />}
    </>
  )
}
