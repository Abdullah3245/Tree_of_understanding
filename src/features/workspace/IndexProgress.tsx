// src/features/workspace/IndexProgress.tsx — "Reading text for search" progress, wherever plan 60 §6.9 shows it: the status
// bar (variant "inline"), the Library info line and the Lab (variant "block"). Presentational: the caller passes the
// search status (`useSearchStatus()` from the search area fits structurally), so this file does not depend on search.
// Renders nothing unless text is being read or the saved index is being restored: never a blocking spinner.
import { LoaderCircle } from 'lucide-react'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'
import { INDEX_PROGRESS } from '@/features/workspace/copy'
import { isIndexing, type IndexStatusLike } from '@/features/workspace/indexStatus'

export interface IndexProgressProps {
  status: IndexStatusLike
  /** inline = one status-bar line with an 80 px bar; block = label, count and a full-width bar. */
  variant?: 'inline' | 'block'
  className?: string
}

export function IndexProgress({ status, variant = 'inline', className }: IndexProgressProps) {
  if (!isIndexing(status)) return null
  const restoring = status.phase === 'restoring'
  const total = Math.max(status.total, 0)
  const done = Math.min(Math.max(status.done, 0), total)
  const text = restoring ? INDEX_PROGRESS.restoring : INDEX_PROGRESS.short(done, total)
  const failed = status.failed ?? 0

  if (variant === 'inline')
    return (
      <span
        data-slot="index-progress"
        data-variant="inline"
        className={cn('inline-flex min-w-0 items-center gap-2 text-xs text-ink-muted', className)}
      >
        <LoaderCircle
          className="size-3.5 shrink-0 animate-spin text-blue-600 motion-reduce:animate-none"
          strokeWidth={2}
          aria-hidden="true"
        />
        <span className="truncate tabular-nums">{text}</span>
        <Progress
          label={INDEX_PROGRESS.label}
          value={restoring ? undefined : done}
          max={total || 1}
          className="w-20 shrink-0"
        />
      </span>
    )

  return (
    <div data-slot="index-progress" data-variant="block" className={cn('grid gap-1.5', className)}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-bold text-ink">{INDEX_PROGRESS.label}</span>
        <span className="text-xs text-ink-muted tabular-nums">
          {restoring ? INDEX_PROGRESS.restoring : `${done} / ${total}`}
        </span>
      </div>
      <Progress label={INDEX_PROGRESS.label} value={restoring ? undefined : done} max={total || 1} />
      {failed > 0 && <p className="text-xs text-warning">{INDEX_PROGRESS.failed(failed)}</p>}
    </div>
  )
}
