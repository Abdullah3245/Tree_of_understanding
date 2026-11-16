// src/features/library/LibraryScreen.tsx — /library/all | recent | unlinked (plan 60 §6.4, PLAN D15 / D20). The query
// lives in `?q=` (free text + filter tokens), the open file in `?file=` (a FilePanel drawer on the right). Results come
// from useSearch, so they are exactly what the palette and the Lab see.
import { useCallback, useMemo, useState } from 'react'
import { CircleAlert, FolderOpen, Plus, Rows3, Rows4, SearchX } from 'lucide-react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { shell } from '@/app/shellStore'
import { Banner } from '@/components/ui/banner'
import { Button } from '@/components/ui/button'
import { EmptyState, emptyFromCopy } from '@/components/ui/empty-state'
import { Segmented } from '@/components/ui/segmented'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { SkeletonFileRow } from '@/components/ui/skeleton'
import { WithTooltip } from '@/components/ui/tooltip'
import { EMPTY, plural } from '@/lib/copy'
import type { FileEntry, FilePath, Id } from '@/lib/model/types'
import { workspace } from '@/lib/persist'
import { markFiles } from '@/lib/privacy'
import {
  clearFilters,
  freeText,
  parseQuery,
  useSearch,
  useSearchStatus,
  useSuggestion,
  type SearchScope,
} from '@/lib/search'
import { useAppStore } from '@/lib/store'
import { actions, useRecentFiles, useView } from '@/lib/store/hooks'
import { FilePanel } from '@/features/file'
import { ConceptPicker } from '@/features/linking'
import { FilterChips, LibrarySearchBar } from '@/features/search'
import { BulkLinkBar } from '@/features/library/BulkLinkBar'
import { FileTable } from '@/features/library/FileTable'
import type { Density, LibraryScope, TableRow } from '@/features/library/rows'

const SCOPES: readonly LibraryScope[] = ['all', 'recent', 'unlinked']
/** The H1 is the place's name, the same words the sidebar uses; the lede says what is in it. */
const SCOPE_TITLE: Record<LibraryScope, string> = {
  all: 'All files',
  recent: 'Recent',
  unlinked: 'Unlinked files',
}
const SCOPE_LEDE: Record<LibraryScope, string> = {
  all: 'Search by idea, by name or by the words inside.',
  recent: 'The files you opened most recently.',
  unlinked: 'Link each file to a concept, or select several and link them together.',
}
/** Recent lists this short get a quiet line under the table instead of an empty white box. */
const SHORT_LIST = 8
const isScope = (s: string | undefined): s is LibraryScope => SCOPES.includes(s as LibraryScope)
const DENSITY_KEY = 'tou:library-density'
const DAY = 86_400_000

type Sort = 'date' | 'name' | 'best'

/** Reads the `:scope` route param itself (PLAN §2). */
export function LibraryScreen() {
  const { scope } = useParams()
  if (!isScope(scope)) return <Navigate to="/library/all" replace />
  return <Library key={scope} scope={scope} />
}

function readDensity(): Density {
  try {
    return localStorage.getItem(DENSITY_KEY) === 'compact' ? 'compact' : 'comfortable'
  } catch {
    return 'comfortable'
  }
}

const anchorOf = (el: HTMLElement) => {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.bottom }
}

function Library({ scope }: { scope: LibraryScope }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const openPath = params.get('file')
  const view = useView()
  const status = useSearchStatus()
  const scan = useAppStore((s) => s.scan)
  const sourceName = useAppStore((s) => s.source.name)
  const recentLog = useAppStore((s) => s.local.recent)
  const recentFiles = useRecentFiles(30)

  const setParam = useCallback(
    (key: 'q' | 'file', value: string | null) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (value) next.set(key, value)
          else next.delete(key)
          return next
        },
        { replace: key === 'q' },
      ),
    [setParams],
  )
  const setQuery = useCallback((v: string) => setParam('q', v.trim() ? v : null), [setParam])

  const searchScope = useMemo<SearchScope>(
    () => (scope === 'recent' ? { kind: 'recent', paths: recentFiles.map((f) => f.path) } : { kind: scope }),
    [scope, recentFiles],
  )
  const results = useSearch(q, { scope: searchScope, conceptLimit: 0 })
  const hasText = results.parsed.hasText

  // Sort: "Best match" by default while there is text; otherwise newest first (recent: last opened first).
  const [sortChoice, setSortChoice] = useState<Sort | null>(null)
  const sort: Sort = sortChoice === 'best' && !hasText ? 'date' : (sortChoice ?? (hasText ? 'best' : 'date'))
  const [density, setDensityState] = useState<Density>(readDensity)
  const setDensity = (d: Density) => {
    setDensityState(d)
    try {
      localStorage.setItem(DENSITY_KEY, d)
    } catch {
      /* private window: the choice lasts for this visit */
    }
  }

  const openedAt = useMemo(() => new Map(recentLog.map((r) => [r.path, r.openedAt])), [recentLog])
  const dateOf = useCallback(
    (e: FileEntry) => (scope === 'recent' ? (openedAt.get(e.path) ?? e.modified) : e.modified),
    [scope, openedAt],
  )

  const rows = useMemo<TableRow[]>(() => {
    const hits = [...results.files]
    if (sort === 'name')
      hits.sort((a, b) =>
        a.entry.name.localeCompare(b.entry.name, undefined, { numeric: true, sensitivity: 'base' }),
      )
    else if (sort === 'date') hits.sort((a, b) => dateOf(b.entry) - dateOf(a.entry))
    const fileRow = (h: (typeof hits)[number]): TableRow => ({ kind: 'file', key: h.entry.path, hit: h })
    if (sort !== 'date') return hits.map(fileRow)
    // Date-sorted lists get group rows: Today, This week, Earlier.
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const bucket = (t: number) =>
      t >= today.getTime() ? 'Today' : t >= today.getTime() - 6 * DAY ? 'This week' : 'Earlier'
    const out: TableRow[] = []
    const groups = new Map<string, Extract<TableRow, { kind: 'group' }>>()
    for (const h of hits) {
      const label = bucket(dateOf(h.entry))
      let group = groups.get(label)
      if (!group) {
        group = { kind: 'group', key: `group:${label}`, label, count: 0 }
        groups.set(label, group)
        out.push(group)
      }
      group.count++
      out.push(fileRow(h))
    }
    return out
  }, [results.files, sort, dateOf])

  // Unlinked inbox: selection, pruned to rows still listed (a file that just got linked leaves the inbox).
  const [selection, setSelection] = useState<ReadonlySet<FilePath>>(new Set())
  const listed = useMemo(() => new Set(results.files.map((h) => h.entry.path)), [results.files])
  const selected = useMemo(() => new Set([...selection].filter((p) => listed.has(p))), [selection, listed])
  const [bulkChoice, setBulkConcept] = useState<Id | null>(null)
  const bulkConcept = selected.size > 0 ? bulkChoice : null

  const [picker, setPicker] = useState<{ paths: FilePath[]; bulk: boolean } | null>(null)

  const openPanel = (e: FileEntry) => {
    actions().recordOpened(e.path)
    setParam('file', e.path)
  }
  const openFile = (e: FileEntry) => {
    // Runs inside the click handler, so the new tab counts as a user gesture and is not blocked (D20).
    workspace.openFile(e.path).catch((err: unknown) =>
      actions().pushToast({
        kind: 'error',
        message: err instanceof Error ? err.message : `Couldn't open ${e.name}.`,
      }),
    )
  }
  const choose = (e: FileEntry) => setPicker({ paths: [e.path], bulk: false })
  const linkSuggested = (e: FileEntry, conceptId: Id, anchor: HTMLElement) =>
    actions().proposeLink([{ status: 'inside', path: e.path }], conceptId, anchorOf(anchor))

  const openEntry = openPath ? view.fileByPath.get(openPath) : undefined
  const filterCount = results.parsed.filters.length
  const loading = scan.scannedAt === null && view.files.length === 0 && scan.status !== 'error'
  const indexing = (status.phase === 'indexing' || status.phase === 'restoring') && status.total > 0
  // The engine fell back to its fuzzy or any-word pass (plan 40 §3): say the rows are approximate.
  const closeMatches =
    hasText && results.total > 0 && (results.mode === 'fuzzy' || results.mode === 'relaxed')

  const shownText = freeText(results.parsed)

  let body: React.ReactNode
  if (loading) {
    body = (
      <div className="flex flex-col gap-1 p-2" aria-busy="true" aria-label="Loading files">
        {Array.from({ length: 8 }, (_, i) => (
          <SkeletonFileRow key={i} />
        ))}
      </div>
    )
  } else if (view.files.length === 0) {
    body = (
      <EmptyState
        icon={FolderOpen}
        title="This folder has no files yet."
        body="Add files to this folder, or open another one."
        action={
          <Button variant="secondary" size="sm" onClick={() => shell().openDialog({ kind: 'openFolder' })}>
            Open a folder
          </Button>
        }
        size="page"
      />
    )
  } else if (results.total === 0 && !q.trim() && scope !== 'all') {
    body =
      scope === 'unlinked' ? (
        <EmptyState
          {...emptyFromCopy(EMPTY.allConnected)}
          action={
            <Button variant="secondary" size="sm" onClick={() => shell().openDialog({ kind: 'addFiles' })}>
              {EMPTY.allConnected.action}
            </Button>
          }
          size="page"
        />
      ) : (
        <EmptyState
          icon={SearchX}
          title="Nothing opened yet."
          body="Files you open from a map, Home or the Library show up here."
          action={
            <Button variant="secondary" size="sm" onClick={() => navigate('/library/all')}>
              Browse all files
            </Button>
          }
          size="page"
        />
      )
  } else if (results.total === 0) {
    body = (
      <EmptyState
        {...emptyFromCopy(EMPTY.library)}
        size="page"
        action={
          <Button variant="secondary" size="sm" onClick={() => setQuery('')}>
            {EMPTY.library.action}
          </Button>
        }
      >
        {filterCount > 0 && (
          <div className="mt-4 flex max-w-xl flex-col items-center gap-3">
            <p className="text-sm text-ink-muted">
              {filterCount === 1
                ? 'A filter is narrowing this search. Removing it usually brings results back.'
                : `${filterCount} filters are narrowing this search. Removing one usually brings results back.`}
            </p>
            <FilterChips
              query={q}
              onQueryChange={setQuery}
              chips={results.chips}
              clearAll={false}
              className="justify-center"
            />
            {hasText && (
              <Button variant="link" size="sm" onClick={() => setQuery(clearFilters(q))}>
                Keep “{freeText(parseQuery(q))}”, remove the filters
              </Button>
            )}
          </div>
        )}
      </EmptyState>
    )
  } else {
    body = (
      <FileTable
        rows={rows}
        scope={scope}
        density={density}
        withSnippets={hasText}
        dateOf={dateOf}
        activePath={openEntry ? openEntry.path : null}
        onOpenPanel={openPanel}
        onOpenFile={openFile}
        onChoose={choose}
        onLinkSuggested={linkSuggested}
        selected={scope === 'unlinked' ? selected : undefined}
        onToggle={(p) =>
          setSelection((s) => {
            const next = new Set([...s].filter((x) => listed.has(x)))
            if (next.has(p)) next.delete(p)
            else next.add(p)
            return next
          })
        }
        onToggleAll={(on) => setSelection(on ? new Set(listed) : new Set())}
        footer={
          scope === 'unlinked' && selected.size > 0 ? <div aria-hidden="true" className="h-20" /> : null
        }
      />
    )
  }

  return (
    <div data-screen="library" className="relative flex h-full min-h-0 w-full">
      <div className="flex min-w-0 flex-1 flex-col gap-5 px-6 pt-8 pb-6 desk:px-10">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            {/* A plain heading: it names the place and never changes or replays while the student types. */}
            <h1 className="font-display text-4xl text-balance text-ink">{SCOPE_TITLE[scope]}</h1>
            <p className="mt-2 text-base text-ink-muted" aria-live="polite">
              <strong className="font-bold text-ink tabular-nums">{plural(results.total, 'file')}</strong>
              {shownText
                ? ` matching “${shownText}”.`
                : filterCount > 0
                  ? ` ${results.total === 1 ? 'matches' : 'match'} the filters below.`
                  : `. ${SCOPE_LEDE[scope]}`}
            </p>
          </div>
          <Button onClick={() => shell().openDialog({ kind: 'addFiles' })}>
            <Plus aria-hidden="true" strokeWidth={1.75} />
            Add files
          </Button>
        </header>

        <LibrarySearchBar
          value={q}
          onValueChange={setQuery}
          resultCount={results.total}
          chips={results.chips}
        >
          <Select value={sort} onValueChange={(v) => setSortChoice(v as Sort)}>
            <SelectTrigger aria-label="Sort files" className="w-[172px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="date">
                {scope === 'recent' ? 'Recently opened' : 'Recently modified'}
              </SelectItem>
              <SelectItem value="name">Name A–Z</SelectItem>
              {hasText && <SelectItem value="best">Best match</SelectItem>}
            </SelectContent>
          </Select>
          {/* Row density: a labelled segmented control when the bar has room, one icon toggle when it does not
              (the file drawer is open, or the window is narrow). Only one of the two is ever displayed. */}
          <Segmented
            aria-label="Row density"
            value={density}
            onValueChange={setDensity}
            className="hidden @[45rem]/bar:inline-flex"
            options={[
              { value: 'comfortable', label: 'Comfortable' },
              { value: 'compact', label: 'Compact' },
            ]}
          />
          <WithTooltip label={density === 'compact' ? 'Comfortable rows' : 'Compact rows'}>
            <Button
              variant="secondary"
              size="icon"
              className="@[45rem]/bar:hidden"
              aria-label={density === 'compact' ? 'Use comfortable rows' : 'Use compact rows'}
              onClick={() => setDensity(density === 'compact' ? 'comfortable' : 'compact')}
            >
              {density === 'compact' ? (
                <Rows3 aria-hidden="true" strokeWidth={1.75} />
              ) : (
                <Rows4 aria-hidden="true" strokeWidth={1.75} />
              )}
            </Button>
          </WithTooltip>
        </LibrarySearchBar>

        {scan.status === 'error' && (
          <Banner
            tone="danger"
            icon={CircleAlert}
            title={`Couldn't read ${sourceName}.`}
            actions={
              <Button variant="secondary" size="sm" onClick={() => void workspace.reconnect()}>
                Reconnect
              </Button>
            }
          >
            The files you already know about stay listed. Reconnect to see what changed.
          </Banner>
        )}
        {(closeMatches || (indexing && hasText)) && (
          <div className="-mt-2 flex flex-col gap-0.5 text-xs text-ink-muted" role="status">
            {closeMatches && <p>No exact matches. Showing close matches.</p>}
            {indexing && hasText && (
              <p>
                Searching names now · text search ready for {status.done} of {status.total} files
              </p>
            )}
          </div>
        )}

        {/* Sized to its rows (up to the space left): a three-row list does not leave a tall empty box below it. */}
        <div className="relative flex min-h-0 flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-xs">
          {/* Skeleton → table (or an empty state): the new content fades in once, 180 ms (plan 60 §3). Keyed by kind
              only, so typing in the search box never replays it. */}
          <div
            key={loading ? 'loading' : results.total > 0 ? 'table' : 'empty'}
            className="flex min-h-0 flex-1 animate-content-in flex-col"
          >
            {body}
          </div>
          {scope === 'unlinked' && (
            <BulkLinkBar
              count={selected.size}
              concept={bulkConcept ? (view.conceptById.get(bulkConcept) ?? null) : null}
              onChooseConcept={() => setPicker({ paths: [...selected], bulk: true })}
              onLink={(anchor) => {
                if (!bulkConcept) return
                actions().proposeLink(
                  [...selected].map((path) => ({ status: 'inside' as const, path })),
                  bulkConcept,
                  anchorOf(anchor),
                )
              }}
              onMarkPrivate={() => {
                markFiles([...selected], 'private', true)
                setSelection(new Set())
              }}
              onClear={() => setSelection(new Set())}
            />
          )}
        </div>
        {scope === 'recent' && !q.trim() && results.total > 0 && results.total <= SHORT_LIST && (
          <p className="-mt-2 px-1 text-xs text-ink-muted">
            Files you open from a map, Home or the Library appear here.
          </p>
        )}
      </div>

      {openEntry && (
        <aside
          aria-label="File details"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !e.defaultPrevented) setParam('file', null)
          }}
          className="w-(--panel-w) shrink-0 scroll-thin overflow-y-auto border-l border-line bg-surface max-desk:absolute max-desk:inset-y-0 max-desk:right-0 max-desk:z-(--z-map-overlay) max-desk:shadow-lg"
        >
          <FilePanel key={openEntry.path} path={openEntry.path} onBack={() => setParam('file', null)} />
        </aside>
      )}

      <LibraryConceptPicker
        picker={picker}
        onClose={() => setPicker(null)}
        onBulkPick={(conceptId) => {
          setBulkConcept(conceptId)
          setPicker(null)
        }}
      />
    </div>
  )
}

/**
 * "Choose…" for one file lists that file's suggestion candidates first (plan 40 §7/§11); the bulk picker only records
 * the concept for the bulk bar.
 */
function LibraryConceptPicker({
  picker,
  onClose,
  onBulkPick,
}: {
  picker: { paths: FilePath[]; bulk: boolean } | null
  onClose(): void
  onBulkPick(conceptId: Id): void
}) {
  const single = picker && !picker.bulk ? picker.paths[0] : undefined
  const { suggestion } = useSuggestion(single ?? '')
  const preferred = useMemo(
    () => (single ? (suggestion?.candidates.map((c) => c.conceptId) ?? []) : []),
    [single, suggestion],
  )
  return (
    <ConceptPicker
      open={picker !== null}
      onOpenChange={(open) => !open && onClose()}
      paths={picker?.paths ?? []}
      preferred={preferred}
      onPick={picker?.bulk ? onBulkPick : undefined}
    />
  )
}
