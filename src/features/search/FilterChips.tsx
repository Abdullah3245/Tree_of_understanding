import { useMemo, useState } from 'react'
import { Chip } from '@/components/ui/chip'
import { useView } from '@/lib/store/hooks'
import {
  clearFilters,
  filterChips,
  parseQuery,
  removeFilter,
  resolveFilters,
  type FilterChip,
} from '@/lib/search'
import { cn } from '@/lib/utils'
import { chipText } from '@/features/search/labels'

export interface FilterChipsProps {
  /** The query string (the single source of truth, plan 40 §5): chips are its filter tokens. */
  query: string
  onQueryChange(query: string): void
  /** Chips already computed by useSearch; computed here when absent. */
  chips?: FilterChip[]
  /** Show "Clear all" when there are two or more chips (default true). */
  clearAll?: boolean
  className?: string
}

/** One removable chip per filter token, in the order typed. A token that matches nothing (a map that does not exist,
 *  a date that cannot be read) shows in danger colours with a hint, instead of silently returning nothing. */
export function FilterChips({ query, onQueryChange, chips, clearAll = true, className }: FilterChipsProps) {
  const view = useView()
  const [now] = useState(() => Date.now())
  const list = useMemo(() => {
    if (chips) return chips
    const parsed = parseQuery(query)
    return parsed.filters.length ? filterChips(parsed, resolveFilters(parsed, view, now)) : []
  }, [chips, query, view, now])
  if (!list.length) return null
  return (
    <ul aria-label="Active filters" className={cn('flex flex-wrap items-center gap-1.5', className)}>
      {list.map((chip) => {
        const text = chipText(chip)
        return (
          <li key={`${chip.token.start}:${chip.token.key}`} className="min-w-0">
            <Chip
              tone="filter"
              selected={!chip.invalid}
              onRemove={() => onQueryChange(removeFilter(query, chip.token))}
              removeLabel={`Remove filter ${text}`}
              className={cn(
                chip.invalid && 'border-danger-line bg-danger-soft text-danger hover:bg-danger-soft',
              )}
            >
              {chip.invalid ? `${text} (no match)` : text}
            </Chip>
          </li>
        )
      })}
      {clearAll && list.length > 1 && (
        <li>
          <button
            type="button"
            onClick={() => onQueryChange(clearFilters(query))}
            className="ml-1 h-7 cursor-pointer rounded-sm px-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 hover:underline"
          >
            Clear all
          </button>
        </li>
      )}
    </ul>
  )
}
