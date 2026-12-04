import { CircleAlert, LoaderCircle, RotateCcw } from 'lucide-react'
import type { AIJob } from '@/api/ai'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { GarmentImage } from './GarmentImage'

const stageLabels: Record<AIJob['stage'], string> = {
  '': '等待处理',
  recognizing: '识别衣物资料',
  segmenting: '生成抠图',
  reviewing: '验收抠图',
  repairing: '修正衣物边界',
  saving: '保存到衣橱',
}

export function IntakePhoto({ job, compact = false }: { job: AIJob; compact?: boolean }) {
  return <GarmentImage garment={{ name: '待处理的衣物照片', color_hex: '', image_url: '', thumb_url: job.thumb_url ?? '' }}
    variant={compact ? 'compact' : 'cover'} decorative
    className={compact ? 'size-10 shrink-0 rounded-md border border-line' : 'rounded-t-xl border-b border-line'} />
}

export function IntakeStatus({ job }: { job: AIJob }) {
  const failed = job.status === 'failed'
  // Async progress for screen readers: polite while running, assertive once failed.
  return <div className="min-w-0" role={failed ? 'alert' : 'status'}>
    <p className={cn('flex items-center gap-1.5 text-sm font-semibold', failed ? 'text-danger' : 'text-ink')}>
      {failed ? <CircleAlert size={15} className="shrink-0" aria-hidden="true" />
        : <LoaderCircle size={15} className="shrink-0 text-accent motion-safe:animate-spin" aria-hidden="true" />}
      {failed ? '自动录入失败' : '自动处理中'}
    </p>
    <p className="mt-1 text-xs leading-5 text-dim wrap-anywhere">
      {failed ? (job.error && /^[\u4e00-\u9fa5]/.test(job.error) ? job.error : '识别失败，请重试或更换照片')
        : <>{stageLabels[job.stage]}{typeof job.progress === 'number' && job.progress > 0 && <span className="tabular-nums">（{job.progress}%）</span>}</>}
    </p>
  </div>
}

interface IntakeActionsProps {
  job: AIJob
  retrying?: boolean
  onRetry: (job: AIJob) => void
  onRemove: (job: AIJob) => void
  className?: string
}

export function IntakeActions({ job, retrying, onRetry, onRemove, className }: IntakeActionsProps) {
  return job.status === 'failed' && <div className={cn('flex flex-wrap gap-1.5', className)}>
    <Button size="small" className="max-sm:min-h-11" busy={retrying}
      onClick={() => onRetry(job)} aria-label="重试 AI 录入">
      {!retrying && <RotateCcw size={14} aria-hidden="true" />}重试
    </Button>
    <Button variant="ghost" size="small" className="max-sm:min-h-11" disabled={retrying}
      onClick={() => onRemove(job)} aria-label="移除失败的 AI 录入任务">移除</Button>
  </div>
}

export function AIIntakeCard(props: IntakeActionsProps) {
  const { job } = props
  return <article className="flex min-w-0 flex-col rounded-xl border border-line bg-panel shadow-panel" aria-label="AI 录入任务">
    <IntakePhoto job={job} />
    <div className="flex min-h-26 flex-1 flex-col gap-2 px-2.5 py-2.5 sm:min-h-32 sm:p-3">
      <IntakeStatus job={job} />
      <IntakeActions {...props} className="mt-auto self-start" />
    </div>
  </article>
}
