import { useEffect, useMemo } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { useShellStore } from '@/app/shellStore'
import { Button } from '@/components/ui/button'
import { SearchField } from '@/components/ui/input'
import { SEARCH } from '@/lib/copy'
import {
  markSearchInput,
  parseQuery,
  useSearchStatus,
  type FilterChip,
  type SearchStatus,
} from '@/lib/search'
import { cn } from '@/lib/utils'
import { FilterChips } from '@/features/search/FilterChips'
import { FilterPopover } from '@/features/search/FilterPopover'

let mountedBars = 0

/** Plan 80 §4.3 contract: the search field reports its index as `data-index-state="idle|indexing|ready"`. */
function indexStateOf(phase: SearchStatus['phase']): 'idle' | 'indexing' | 'ready' {
  if (phase === 'ready') return 'ready'
  if (phase === 'indexing' || phase === 'restoring') return 'indexing'
  return 'idle'
}

export interface LibrarySearchBarProps {
  /** The `?q=` value: free text and filter tokens together. */
  value: string
  onValueChange(value: string): void
  /** Files the current query returns ("Show {n} files" in the popover). */
  resultCount: number
  /** Chips computed by useSearch (saves resolving the filters twice). */
  chips?: FilterChip[]
  placeholder?: string
  className?: string
  /** Extra controls at the end of the first row (sort, density). */
  children?: React.ReactNode
}

/**
 * Library toolbar row 1 + 2 (plan 60 §6.4, PLAN D15): the search field, the "Open search filters" button with its count
 * badge, then the active filter chips. The topbar's filter button opens the same popover through the shell store.
 */
export function LibrarySearchBar({
  value,
  onValueChange,
  resultCount,
  chips,
  placeholder = 'Search by idea, name or words inside',
  className,
  children,
}: LibrarySearchBarProps) {
  const filtersOpen = useShellStore((s) => s.filtersOpen)
  const indexState = indexStateOf(useSearchStatus().phase)
  const setFiltersOpen = useShellStore((s) => s.setFiltersOpen)
  // The topbar button may have opened the popover; leaving the Library closes it, so it never reopens by surprise.
  // The close waits one task and only happens when no search bar is mounted any more: StrictMode's mount → unmount →
  // mount (and a scope change, which remounts the Library) must not close a popover the topbar just opened.
  useEffect(() => {
    mountedBars++
    return () => {
      mountedBars--
      setTimeout(() => {
        if (mountedBars === 0) useShellStore.getState().setFiltersOpen(false)
      }, 0)
    }
  }, [])
  const count = useMemo(() => (value.trim() ? parseQuery(value).filters.length : 0), [value])
  const change = (next: string) => {
    markSearchInput(next)
    onValueChange(next)
  }
  const label = count > 0 ? `${SEARCH.filtersButton} (${count} active)` : SEARCH.filtersButton

  return (
    // A size container (`bar`): the toolbar stays on one row and the controls passed as children can switch to compact
    // forms with `@[45rem]/bar:` variants when the file drawer narrows the column.
    <div
      className={cn('@container/bar flex min-w-0 flex-col gap-2.5', className)}
      data-slot="library-search-bar"
    >
      <div className="flex min-w-0 items-center gap-2">
        <SearchField
          value={value}
          onValueChange={change}
          aria-label="Search files"
          data-index-state={indexState}
          placeholder={placeholder}
          clearLabel="Clear search"
          className="w-[360px] max-w-full min-w-40 shrink"
          autoComplete="off"
          spellCheck={false}
        />
        <FilterPopover
          query={value}
          onQueryChange={change}
          resultCount={resultCount}
          open={filtersOpen}
          onOpenChange={setFiltersOpen}
          align="start"
          tooltip={SEARCH.filtersButton}
        >
          <Button variant="secondary" size="icon" aria-label={label} className="relative">
            <SlidersHorizontal aria-hidden="true" strokeWidth={1.75} />
            {count > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-1.5 -right-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-blue-600 px-1 text-xs leading-none font-bold text-white tabular-nums ring-2 ring-canvas"
              >
                {count}
              </span>
            )}
          </Button>
        </FilterPopover>
        {children && <div className="ml-auto flex shrink-0 items-center gap-2">{children}</div>}
      </div>
      <FilterChips query={value} onQueryChange={change} chips={chips} />
    </div>
  )
}
