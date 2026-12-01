// src/features/library/FileTable.tsx — the Library's virtualised table (plan 60 §6.4): role="table" with aria-rowcount, a
// sticky 40 px header, date group rows as virtual items, and one grid per row so columns line up without a <table>.
import { memo, useRef, type ReactNode } from 'react'
import { Ellipsis, ExternalLink, Link2, LockKeyhole, LockKeyholeOpen, Waypoints } from 'lucide-react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { FileIcon } from '@/components/ui/file-icon'
import { WithTooltip } from '@/components/ui/tooltip'
import { formatDate, formatRelative } from '@/lib/format'
import type { EpochMs, FileEntry, FilePath, Id } from '@/lib/model/types'
import { canOpenFile } from '@/lib/privacy/demo'
import { relockFile } from '@/lib/privacy/fileLock'
import { useAppStore } from '@/lib/store'
import { conceptHref, highlightRanges, type FileHit } from '@/lib/search'
import { useView } from '@/lib/store/hooks'
import { cn } from '@/lib/utils'
import {
  fileMeta,
  HEADER_HEIGHT,
  type Density,
  type LibraryScope,
  type TableRow,
} from '@/features/library/rows'
import { FILE_LOCK_COPY } from '@/features/privacy/copy'
import { openFileLockDialog } from '@/features/privacy/fileLockDialogStore'
import { Highlight } from '@/features/search/Highlight'
import { ResultSnippet } from '@/features/search/ResultSnippet'
import { SuggestionChip } from '@/features/search/SuggestionChip'
import { useResolvedSuggestion } from '@/features/search/useResolvedSuggestion'

const GROUP_HEIGHT = 36
const ROW_HEIGHT: Record<Density, number> = { comfortable: 56, compact: 44 }
const SNIPPET_EXTRA = 16
const MAX_CHIPS = 3

// The scroller is a size container (`table`). Below 48rem of its own width (the file drawer is open, or the window is
// narrow) the table drops the date column, lets Name and Concepts shrink and keeps every row action in view, instead
// of scrolling sideways with the actions clipped off the right edge.
const COLS: Record<'linked' | 'unlinked', string> = {
  linked:
    'grid-cols-[minmax(260px,1.3fr)_minmax(200px,1fr)_120px_104px] @max-[48rem]/table:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_104px]',
  unlinked:
    'grid-cols-[44px_minmax(240px,1.3fr)_minmax(200px,1fr)_112px_180px] @max-[48rem]/table:grid-cols-[28px_minmax(0,1.2fr)_minmax(0,1fr)_140px]',
}
/** The date cell and header: hidden in the narrow layout (the drawer shows the date of the open file). */
const DATE_CELL = '@max-[48rem]/table:hidden'
/** Only the controls inside a cell sit above the row's stretched open button; plain text falls through to it. */
const ABOVE_ROW = 'relative z-[1]'

export interface FileTableProps {
  rows: TableRow[]
  scope: LibraryScope
  density: Density
  /** The query has free text: rows show the passage that matched. */
  withSnippets: boolean
  /** The date column: modified, or opened (recent). */
  dateOf(entry: FileEntry): EpochMs
  /** The file open in the drawer. */
  activePath: FilePath | null
  onOpenPanel(entry: FileEntry): void
  onOpenFile(entry: FileEntry): void
  /** Opens the concept picker for one file. */
  onChoose(entry: FileEntry, anchor: HTMLElement): void
  /** Unlinked scope: link to the suggested concept (anchor = the button, for the relationship popover). */
  onLinkSuggested?(entry: FileEntry, conceptId: Id, anchor: HTMLElement): void
  selected?: ReadonlySet<FilePath>
  onToggle?(path: FilePath): void
  onToggleAll?(on: boolean): void
  /** Rendered below the last row (for the bulk action bar's clearance). */
  footer?: ReactNode
  /** Initial viewport size for the virtualizer (jsdom has no layout). */
  initialRect?: { width: number; height: number }
}

export function FileTable(props: FileTableProps) {
  const { rows, scope, density, withSnippets, selected, onToggleAll, footer, initialRect } = props
  const scrollRef = useRef<HTMLDivElement>(null)
  const unlinked = scope === 'unlinked'
  const fileHeight = ROW_HEIGHT[density] + (withSnippets ? SNIPPET_EXTRA : 0)
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => (rows[i]?.kind === 'group' ? GROUP_HEIGHT : fileHeight),
    getItemKey: (i) => rows[i]?.key ?? i,
    overscan: 10,
    scrollMargin: HEADER_HEIGHT,
    initialRect,
  })
  const fileRows = rows.filter((r) => r.kind === 'file')
  const selectedCount = selected ? fileRows.filter((r) => selected.has(r.hit.entry.path)).length : 0
  const allSelected = fileRows.length > 0 && selectedCount === fileRows.length
  const cols = COLS[unlinked ? 'unlinked' : 'linked']

  return (
    <div
      ref={scrollRef}
      className="@container/table relative min-h-0 flex-1 scroll-thin overflow-auto"
      data-testid="library-scroller"
    >
      <div
        role="table"
        aria-label="Files"
        aria-rowcount={rows.length + 1}
        className={cn('relative @max-[48rem]/table:min-w-0', unlinked ? 'min-w-[860px]' : 'min-w-[720px]')}
      >
        <div role="rowgroup" className="sticky top-0 z-(--z-sticky)">
          <div
            role="row"
            aria-rowindex={1}
            className={cn(
              'grid h-10 items-center gap-4 border-b border-line bg-mist-50 px-4 text-xs font-bold text-ink-muted @max-[48rem]/table:gap-3',
              cols,
            )}
          >
            {unlinked && (
              <span role="columnheader" className="flex items-center">
                <input
                  type="checkbox"
                  aria-label={allSelected ? 'Clear selection' : 'Select all files'}
                  checked={allSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = selectedCount > 0 && !allSelected
                  }}
                  onChange={(e) => onToggleAll?.(e.target.checked)}
                  className="size-4 cursor-pointer accent-blue-600"
                />
              </span>
            )}
            <span role="columnheader">Name</span>
            <span role="columnheader">{unlinked ? 'Suggested' : 'Linked concepts'}</span>
            <span role="columnheader" className={DATE_CELL}>
              {scope === 'recent' ? 'Opened' : 'Modified'}
            </span>
            <span role="columnheader">
              <span className="sr-only">Actions</span>
            </span>
          </div>
        </div>
        <div role="rowgroup" className="relative" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((item) => {
            const row = rows[item.index]!
            const style = {
              height: item.size,
              transform: `translateY(${item.start - HEADER_HEIGHT}px)`,
            }
            return row.kind === 'group' ? (
              <div
                key={item.key}
                role="row"
                aria-rowindex={item.index + 2}
                style={style}
                className="absolute inset-x-0 top-0 flex items-end border-b border-line bg-canvas px-4 pb-1.5"
              >
                <span role="cell" className="flex items-baseline gap-2 text-xs font-bold text-ink">
                  {row.label}
                  <span className="font-normal text-ink-muted tabular-nums">{row.count}</span>
                </span>
              </div>
            ) : (
              <FileRowItem
                key={item.key}
                rowIndex={item.index + 2}
                style={style}
                hit={row.hit}
                cols={cols}
                {...props}
              />
            )
          })}
        </div>
        {footer}
      </div>
    </div>
  )
}

interface RowProps extends FileTableProps {
  rowIndex: number
  style: React.CSSProperties
  hit: FileHit
  cols: string
}

const FileRowItem = memo(function FileRowItem({
  rowIndex,
  style,
  hit,
  cols,
  scope,
  density,
  withSnippets,
  dateOf,
  activePath,
  onOpenPanel,
  onOpenFile,
  onChoose,
  onLinkSuggested,
  selected,
  onToggle,
}: RowProps) {
  const entry = hit.entry
  const unlinked = scope === 'unlinked'
  const active = activePath === entry.path
  const checked = !!selected?.has(entry.path)
  const date = dateOf(entry)
  const openable = canOpenFile(entry)
  const nameRanges = hit.terms.length ? highlightRanges(entry.name, hit.terms) : []

  return (
    <div
      role="row"
      aria-rowindex={rowIndex}
      aria-selected={unlinked ? checked : undefined}
      data-path={entry.path}
      data-active={active || undefined}
      style={style}
      className={cn(
        // No colour transition: rows slide under a resting pointer while scrolling (R8 frame budget, as in Folders).
        'group/row absolute inset-x-0 top-0 grid items-center gap-4 border-b border-line px-4 @max-[48rem]/table:gap-3',
        cols,
        active ? 'bg-accent' : checked ? 'bg-blue-50' : 'hover:bg-mist-50',
      )}
    >
      {unlinked && (
        <span role="cell" className="flex items-center">
          <input
            type="checkbox"
            aria-label={`Select ${entry.name}`}
            checked={checked}
            onChange={() => onToggle?.(entry.path)}
            className={cn(ABOVE_ROW, 'size-4 cursor-pointer accent-blue-600')}
          />
        </span>
      )}
      <span role="cell" className="flex min-w-0 items-center gap-3">
        <FileIcon
          kind={entry.kind}
          size={density === 'compact' ? 28 : 32}
          missing={entry.missing}
          locked={entry.locked}
        />
        <span className="flex min-w-0 flex-1 flex-col">
          <button
            type="button"
            onClick={() => onOpenPanel(entry)}
            aria-current={active ? 'true' : undefined}
            title={`Show details for ${entry.name}`}
            className="min-w-0 cursor-pointer truncate text-left text-sm font-bold text-ink outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus"
          >
            <Highlight text={entry.name} ranges={nameRanges} />
          </button>
          <span className="truncate text-xs text-ink-muted">{fileMeta(entry)}</span>
          {withSnippets && <ResultSnippet hit={hit} maxChars={160} className="mt-0.5" />}
        </span>
      </span>
      <span role="cell" className="flex min-w-0 items-center">
        {unlinked ? <SuggestedCell entry={entry} /> : <ConceptChips entry={entry} />}
      </span>
      <span
        role="cell"
        className={cn('truncate text-xs text-ink-muted tabular-nums', DATE_CELL)}
        title={formatDate(date)}
      >
        {formatRelative(date)}
      </span>
      <span role="cell" className="flex items-center justify-end gap-1">
        {unlinked ? (
          <UnlinkedActions entry={entry} onChoose={onChoose} onLinkSuggested={onLinkSuggested} />
        ) : (
          <WithTooltip label="Link to a concept">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Link ${entry.name} to a concept`}
              disabled={entry.missing}
              onClick={(e) => onChoose(entry, e.currentTarget)}
              className={ABOVE_ROW}
            >
              <Link2 aria-hidden="true" strokeWidth={1.75} />
            </Button>
          </WithTooltip>
        )}
        <WithTooltip
          label={
            openable
              ? 'Open in a new tab'
              : entry.missing
                ? 'This file is missing'
                : entry.locked
                  ? FILE_LOCK_COPY.openLocked
                  : 'Hidden in Demo mode'
          }
        >
          <span className={cn(ABOVE_ROW, 'inline-flex')}>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Open ${entry.name} in a new tab`}
              disabled={!openable}
              onClick={() => onOpenFile(entry)}
            >
              <ExternalLink aria-hidden="true" strokeWidth={1.75} />
            </Button>
          </span>
        </WithTooltip>
        <RowMenu entry={entry} />
      </span>
    </div>
  )
})

/** The row's "More actions" menu: the password lock (an in-app lock; the file on disk is not changed). */
function RowMenu({ entry }: { entry: FileEntry }) {
  const readOnly = useAppStore((s) => s.readOnly)
  return (
    <DropdownMenu modal={false}>
      <WithTooltip label="More actions">
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={FILE_LOCK_COPY.rowMenu(entry.name)}
            className={ABOVE_ROW}
          >
            <Ellipsis aria-hidden="true" strokeWidth={1.75} />
          </Button>
        </DropdownMenuTrigger>
      </WithTooltip>
      <DropdownMenuContent align="end">
        {!entry.hasLock ? (
          <DropdownMenuItem disabled={readOnly} onSelect={() => openFileLockDialog(entry.path, 'lock')}>
            <LockKeyhole aria-hidden="true" strokeWidth={1.75} />
            {FILE_LOCK_COPY.panel.lockButton}
          </DropdownMenuItem>
        ) : (
          <>
            {entry.locked ? (
              <DropdownMenuItem onSelect={() => openFileLockDialog(entry.path, 'unlock')}>
                <LockKeyholeOpen aria-hidden="true" strokeWidth={1.75} />
                {FILE_LOCK_COPY.panel.unlockButton}
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onSelect={() => relockFile(entry.path)}>
                <LockKeyhole aria-hidden="true" strokeWidth={1.75} />
                {FILE_LOCK_COPY.panel.lockAgain}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem disabled={readOnly} onSelect={() => openFileLockDialog(entry.path, 'remove')}>
              {FILE_LOCK_COPY.panel.removeButton}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ConceptChips({ entry }: { entry: FileEntry }) {
  const view = useView()
  const navigate = useNavigate()
  const concepts = entry.conceptIds.map((id) => view.conceptById.get(id)).filter((c) => !!c)
  if (!concepts.length) return <span className="text-xs text-ink-muted">Not linked yet</span>
  const shown = concepts.slice(0, MAX_CHIPS)
  const rest = concepts.slice(MAX_CHIPS)
  // Narrow table (drawer open): one chip plus a count, so the first concept stays readable instead of every chip
  // being cut to a letter.
  const narrowRest = concepts.slice(1)
  return (
    <span className="flex min-w-0 items-center gap-1.5 overflow-hidden">
      {shown.map((c, i) => (
        <Chip
          key={c.id}
          tone="concept"
          className={cn(ABOVE_ROW, 'min-w-0 shrink', i > 0 && '@max-[48rem]/table:hidden')}
          aria-label={`Go to ${c.name} in ${view.mapById.get(c.mapId)?.name ?? 'its map'}`}
          onClick={() => navigate(`${conceptHref(c)}&file=${encodeURIComponent(entry.path)}`)}
        >
          {c.name}
        </Chip>
      ))}
      {rest.length > 0 && <MoreChip concepts={rest} className="@max-[48rem]/table:hidden" />}
      {narrowRest.length > 0 && (
        <MoreChip concepts={narrowRest} className="hidden @max-[48rem]/table:inline-flex" />
      )}
    </span>
  )
}

function MoreChip({ concepts, className }: { concepts: Array<{ name: string }>; className?: string }) {
  const names = concepts.map((c) => c.name).join(', ')
  return (
    <WithTooltip label={names}>
      <span
        tabIndex={0}
        aria-label={`${concepts.length} more: ${names}`}
        className={cn(
          ABOVE_ROW,
          'inline-flex h-7 shrink-0 items-center rounded-sm border border-mist-300 px-2 text-xs font-bold text-ink-muted',
          className,
        )}
      >
        +{concepts.length}
      </span>
    </WithTooltip>
  )
}

function SuggestedCell({ entry }: { entry: FileEntry }) {
  const s = useResolvedSuggestion(entry.path)
  // The column header already says "Suggested": only a weaker match carries a word ("Maybe"), so the chip keeps the room.
  return <SuggestionChip suggestion={s} showStrength={s.strength !== 'strong'} className="min-w-0" />
}

function UnlinkedActions({
  entry,
  onChoose,
  onLinkSuggested,
}: {
  entry: FileEntry
  onChoose: FileTableProps['onChoose']
  onLinkSuggested: FileTableProps['onLinkSuggested']
}) {
  const s = useResolvedSuggestion(entry.path)
  const concept = s.concept
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        aria-label={concept ? `Link ${entry.name} to ${concept.name}` : `Link ${entry.name} to a concept`}
        className={cn(ABOVE_ROW, '@max-[48rem]/table:w-8 @max-[48rem]/table:px-0')}
        onClick={(e) =>
          concept && onLinkSuggested
            ? onLinkSuggested(entry, concept.id, e.currentTarget)
            : onChoose(entry, e.currentTarget)
        }
      >
        <Link2 aria-hidden="true" strokeWidth={1.75} />
        <span className="@max-[48rem]/table:sr-only">Link</span>
      </Button>
      {/* "Link" takes the suggestion; this picks any other concept (with the file's candidates listed first). */}
      <WithTooltip label={concept ? 'Choose another concept' : 'Choose a concept'}>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Choose a concept for ${entry.name}`}
          className={ABOVE_ROW}
          onClick={(e) => onChoose(entry, e.currentTarget)}
        >
          <Waypoints aria-hidden="true" strokeWidth={1.75} />
        </Button>
      </WithTooltip>
    </>
  )
}
