import { Sparkles, Waypoints } from 'lucide-react'
import { Chip } from '@/components/ui/chip'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import type { ResolvedSuggestion } from '@/features/search/useResolvedSuggestion'

export interface SuggestionChipProps {
  suggestion: ResolvedSuggestion
  className?: string
  /** Show "Suggested" / "Maybe" as a word beside the chip (default true). */
  showStrength?: boolean
}

/**
 * The concept the file's own text points to (R10). "Suggested" when the TF-IDF evidence is strong, "Maybe" when it
 * is only possible, "No clear match" otherwise; a skeleton while the file has not been read yet.
 */
export function SuggestionChip({ suggestion: s, className, showStrength = true }: SuggestionChipProps) {
  if (s.status === 'pending')
    return (
      <span className={cn('inline-flex items-center gap-2', className)}>
        <Skeleton className="h-7 w-28 rounded-sm" aria-hidden="true" />
        <span className="sr-only">Reading file…</span>
      </span>
    )
  if (!s.concept || s.status === 'none')
    return <span className={cn('text-xs text-ink-muted', className)}>No clear match</span>
  const strong = s.strength === 'strong'
  const terms = s.suggestion?.top?.terms ?? []
  // The chip may truncate in a narrow column: the tooltip always carries the full name, its map and the evidence.
  const title = [
    s.map ? `${s.concept.name} · ${s.map.name}` : s.concept.name,
    terms.length ? `Matched: ${terms.join(', ')}` : null,
  ]
    .filter(Boolean)
    .join('\n')
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2', className)}>
      <Chip tone="suggestion" icon={strong ? Sparkles : Waypoints} className="min-w-0" title={title}>
        {s.concept.name}
      </Chip>
      {!showStrength && (
        <span className="sr-only">
          {strong ? 'Suggested' : 'Maybe'}
          {s.map && `, in ${s.map.name}`}
        </span>
      )}
      {showStrength && (
        <span className="shrink-0 text-xs text-ink-muted">
          <span className={cn('font-bold', strong ? 'text-blue-700' : 'text-ink-muted')}>
            {strong ? 'Suggested' : 'Maybe'}
          </span>
          {s.map && <span className="sr-only">, in {s.map.name}</span>}
        </span>
      )}
    </span>
  )
}
