import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  ChevronsUpDown,
  Folder,
  FolderOpen,
  Folders,
  Link2,
  NotebookPen,
  Plus,
} from 'lucide-react'
import { motion } from 'motion/react'
import { Button } from '@/components/ui/button'
import { Count } from '@/components/ui/count'
import { FileIcon } from '@/components/ui/file-icon'
import type {
  EmptyRowData,
  FileRowData,
  FolderRow,
  FolderRowData,
  FolderSort,
  FolderSortKey,
  RootRow,
} from '@/features/folders/flattenFolderRows'
import { formatDate, formatRelative } from '@/lib/format'
import { setDragPaths } from '@/lib/fs/drop'
import type { FilePath, Id, WorkspaceView } from '@/lib/model/types'
import { cn } from '@/lib/utils'

/** Row heights (px). Fixed per kind, so the virtual list never measures (R8: smooth across 800+ rows). */
const ROW_HEIGHT: Record<FolderRow['kind'], number> = { root: 44, folder: 44, file: 48, empty: 40 }
const GRID = 'grid grid-cols-[minmax(320px,1.4fr)_minmax(200px,0.8fr)_128px] items-center gap-4'
const indent = (depth: number) => 16 + depth * 20

export interface FolderTreeProps {
  rows: FolderRow[]
  mapName: string
  view: Pick<WorkspaceView, 'conceptById'>
  selectedKey: string | null
  openPath: FilePath | null
  sort: FolderSort
  onSort(key: FolderSortKey): void
  onSelect(row: FolderRow): void
  onToggle(row: RootRow | FolderRowData, open: boolean): void
  onOpenFile(row: FileRowData): void
  onAddFile(conceptId: Id): void
  /** A drag hovering a folder row (null = left). */
  dropTargetId: Id | null
  onFolderDragOver(e: DragEvent<HTMLElement>, conceptId: Id): void
  onFolderDragLeave(e: DragEvent<HTMLElement>, conceptId: Id): void
  onFolderDrop(e: DragEvent<HTMLElement>, conceptId: Id): void
  /** The rows the last link made (NEW badge + 1.2 s settle). */
  newLink: { conceptId: Id; paths: readonly FilePath[]; at: number } | null
  /** Shown instead of rows (skeletons, empty states). */
  placeholder?: ReactNode
}

/**
 * The virtualised Folders tree (plan 60 §6.3, R8, R12, R7b). One focusable row at a time (roving tabIndex):
 * ↑ ↓ Home End move, → opens / enters a folder, ← closes / goes to the parent, Enter toggles a folder or opens a file
 * in the side panel, Space selects. Folder rows accept file drops; file rows are drag sources.
 */
export function FolderTree(props: FolderTreeProps) {
  const { rows, mapName, sort, onSort, newLink, placeholder } = props
  const treeId = useId()
  const scrollRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  const focusIndex = useRef<number | null>(null)
  const activeIndex = Math.min(active, Math.max(rows.length - 1, 0))

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => ROW_HEIGHT[rows[i]?.kind ?? 'file'],
    getItemKey: (i) => rows[i]?.key ?? i,
    overscan: 8,
  })

  // Moving focus to a row that may not be mounted yet: scroll it in, then focus it once it renders.
  const moveTo = useCallback(
    (index: number) => {
      const i = Math.max(0, Math.min(rows.length - 1, index))
      setActive(i)
      focusIndex.current = i
      virtualizer.scrollToIndex(i, { align: 'auto' })
    },
    [rows.length, virtualizer],
  )
  useLayoutEffect(() => {
    const i = focusIndex.current
    if (i === null) return
    let tries = 0
    let frame = 0
    const attempt = () => {
      const el = scrollRef.current?.querySelector<HTMLElement>(`[data-row-index="${i}"]`)
      if (el) {
        el.focus({ preventScroll: true })
        focusIndex.current = null
      } else if (tries++ < 6) frame = requestAnimationFrame(attempt)
    }
    attempt()
    return () => cancelAnimationFrame(frame)
  })

  // After a link, bring the new row into view (the map changed too: shared store).
  const lastScrolled = useRef(0)
  useEffect(() => {
    if (!newLink || newLink.at === lastScrolled.current || Date.now() - newLink.at > 10_000) return
    const i = rows.findIndex(
      (r) => r.kind === 'file' && r.conceptId === newLink.conceptId && newLink.paths.includes(r.path),
    )
    if (i === -1) return
    lastScrolled.current = newLink.at
    virtualizer.scrollToIndex(i, { align: 'center' })
  }, [newLink, rows, virtualizer])

  const parentIndex = (i: number) => {
    const depth = rows[i]?.depth ?? 0
    for (let j = i - 1; j >= 0; j--) if ((rows[j]?.depth ?? 0) < depth) return j
    return -1
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>, i: number) => {
    const row = rows[i]
    if (!row || e.target !== e.currentTarget) return
    const toggleable = row.kind === 'root' || row.kind === 'folder'
    switch (e.key) {
      case 'ArrowDown':
        moveTo(i + 1)
        break
      case 'ArrowUp':
        moveTo(i - 1)
        break
      case 'Home':
        moveTo(0)
        break
      case 'End':
        moveTo(rows.length - 1)
        break
      case 'ArrowRight':
        if (toggleable && !row.expanded) props.onToggle(row, true)
        else if (toggleable && rows[i + 1] && rows[i + 1]!.depth > row.depth) moveTo(i + 1)
        else return
        break
      case 'ArrowLeft':
        if (toggleable && row.expanded) props.onToggle(row, false)
        else if (parentIndex(i) >= 0) moveTo(parentIndex(i))
        else return
        break
      case 'Enter':
        if (toggleable) props.onToggle(row, !row.expanded)
        else if (row.kind === 'file') props.onOpenFile(row)
        else props.onAddFile(row.conceptId)
        break
      case ' ':
        props.onSelect(row)
        break
      default:
        return
    }
    e.preventDefault()
  }
  // TreeRow is memoised: hand it a stable key handler that always runs the latest one, so scrolling (which re-renders
  // this list every frame) does not re-render every mounted row (R8: ≤ 5 % slow frames while scrolling).
  const keyDownRef = useRef(onKeyDown)
  useLayoutEffect(() => {
    keyDownRef.current = onKeyDown
  })
  const onRowKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>, i: number) => keyDownRef.current(e, i),
    [],
  )

  // Plan 60 §3 folder expand: rows that just appeared (a folder opened, a filter widened, a link added a row) fade in
  // over 120 ms. Opacity only, on the row's positioned wrapper; no height animation on a virtual list. The set is
  // dropped after the fade so rows scrolled into view later never replay it.
  const [shown, setShown] = useState<{ rows: readonly FolderRow[]; entering: ReadonlySet<string> }>(() => ({
    rows,
    entering: new Set(),
  }))
  if (shown.rows !== rows) {
    const before = new Set(shown.rows.map((r) => r.key))
    const entering = new Set<string>()
    if (before.size > 0) for (const r of rows) if (!before.has(r.key)) entering.add(r.key)
    setShown({ rows, entering })
  }
  useEffect(() => {
    if (shown.entering.size === 0) return
    const t = setTimeout(() => setShown((s) => ({ rows: s.rows, entering: new Set() })), 200)
    return () => clearTimeout(t)
  }, [shown.entering])

  const items = virtualizer.getVirtualItems()
  // Roving tabindex on a virtual list: when the active row has scrolled out (and unmounted), the first rendered row
  // takes the tab stop, so Tab can always reach the tree.
  const tabbableIndex = items.some((it) => it.index === activeIndex)
    ? activeIndex
    : (items[0]?.index ?? activeIndex)

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-xs">
      <div
        className={cn(
          GRID,
          'h-10 shrink-0 border-b border-line bg-muted px-4 text-xs font-bold text-ink-muted',
        )}
        data-testid="folders-header"
      >
        <SortButton label="Name" aria="Sort files by name" sortKey="name" sort={sort} onSort={onSort} />
        <span>Linked concepts</span>
        <SortButton
          label="Modified"
          aria="Sort files by modified date"
          sortKey="modified"
          sort={sort}
          onSort={onSort}
        />
      </div>
      {placeholder ?? (
        <div
          ref={scrollRef}
          data-testid="folders-scroller"
          className="relative min-h-0 flex-1 animate-content-in scroll-thin overflow-y-auto overscroll-contain"
        >
          <div
            role="tree"
            aria-label={`${mapName} concept folders`}
            className="relative w-full"
            style={{ height: virtualizer.getTotalSize() }}
          >
            {items.map((item) => {
              const row = rows[item.index]
              if (!row) return null
              const isNew =
                row.kind === 'file' &&
                !!newLink &&
                newLink.conceptId === row.conceptId &&
                newLink.paths.includes(row.path)
              return (
                <div
                  key={item.key}
                  role="none"
                  className={cn('absolute inset-x-0 top-0', shown.entering.has(row.key) && 'animate-fade-in')}
                  style={{ height: item.size, transform: `translateY(${item.start}px)` }}
                >
                  <TreeRow
                    row={row}
                    index={item.index}
                    treeId={treeId}
                    tabbable={item.index === tabbableIndex}
                    selected={
                      props.selectedKey === row.key ||
                      (row.kind === 'file' && props.openPath === row.path && props.selectedKey === null)
                    }
                    dropHover={row.kind === 'folder' && props.dropTargetId === row.conceptId}
                    isNew={isNew}
                    newAt={isNew ? newLink!.at : 0}
                    view={props.view}
                    onKeyDown={onRowKeyDown}
                    onFocusRow={setActive}
                    onSelect={props.onSelect}
                    onToggle={props.onToggle}
                    onOpenFile={props.onOpenFile}
                    onAddFile={props.onAddFile}
                    onFolderDragOver={props.onFolderDragOver}
                    onFolderDragLeave={props.onFolderDragLeave}
                    onFolderDrop={props.onFolderDrop}
                  />
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

function SortButton({
  label,
  aria,
  sortKey,
  sort,
  onSort,
}: {
  label: string
  aria: string
  sortKey: FolderSortKey
  sort: FolderSort
  onSort(key: FolderSortKey): void
}) {
  const active = sort.key === sortKey
  const Icon = !active ? ChevronsUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown
  return (
    <button
      type="button"
      aria-label={aria}
      data-active={active || undefined}
      data-dir={active ? sort.dir : undefined}
      title={
        active
          ? sort.dir === 'asc'
            ? 'Ascending · click to reverse'
            : 'Descending · click to reverse'
          : undefined
      }
      onClick={() => onSort(sortKey)}
      className={cn(
        '-ml-1.5 inline-flex h-7 w-fit cursor-pointer items-center gap-1 rounded-sm px-1.5 transition-colors hover:bg-mist-200/70 hover:text-ink',
        active && 'text-ink',
      )}
    >
      {label}
      <Icon className="size-3.5" strokeWidth={2} aria-hidden="true" />
    </button>
  )
}

interface TreeRowProps {
  row: FolderRow
  index: number
  treeId: string
  tabbable: boolean
  selected: boolean
  dropHover: boolean
  isNew: boolean
  newAt: number
  view: Pick<WorkspaceView, 'conceptById'>
  onKeyDown(e: KeyboardEvent<HTMLDivElement>, index: number): void
  onFocusRow(index: number): void
  onSelect: FolderTreeProps['onSelect']
  onToggle: FolderTreeProps['onToggle']
  onOpenFile: FolderTreeProps['onOpenFile']
  onAddFile: FolderTreeProps['onAddFile']
  onFolderDragOver: FolderTreeProps['onFolderDragOver']
  onFolderDragLeave: FolderTreeProps['onFolderDragLeave']
  onFolderDrop: FolderTreeProps['onFolderDrop']
}

const TreeRow = memo(function TreeRow(p: TreeRowProps) {
  const { row, index, tabbable, selected } = p
  const common = {
    id: `${p.treeId}-${index}`,
    role: 'treeitem' as const,
    tabIndex: tabbable ? 0 : -1,
    'aria-level': row.level,
    'aria-posinset': row.posinset,
    'aria-setsize': row.setsize,
    'aria-selected': selected,
    'data-row-index': index,
    'data-row-kind': row.kind,
    onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => p.onKeyDown(e, index),
    onFocus: () => p.onFocusRow(index),
  }
  const base = cn(
    GRID,
    // No colour transition on rows: rows slide under a resting pointer while the list scrolls, and animating each
    // one's hover background cost a dropped frame per wheel step at 583 files (R8). Hover is an instant change.
    'relative h-full cursor-default px-4 text-sm outline-hidden select-none',
    'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus focus-visible:outline-solid',
    selected ? 'bg-accent' : 'hover:bg-mist-100',
  )

  if (row.kind === 'root' || row.kind === 'folder') {
    const isRoot = row.kind === 'root'
    const name = row.name
    const open = row.expanded
    const FolderIcon = isRoot ? Folders : open || p.dropHover ? FolderOpen : Folder
    const folderProps =
      row.kind === 'folder'
        ? {
            'data-concept-id': row.conceptId,
            'data-drop-target': p.dropHover ? 'true' : 'false',
            onDragEnter: (e: DragEvent<HTMLDivElement>) => p.onFolderDragOver(e, row.conceptId),
            onDragOver: (e: DragEvent<HTMLDivElement>) => p.onFolderDragOver(e, row.conceptId),
            onDragLeave: (e: DragEvent<HTMLDivElement>) => p.onFolderDragLeave(e, row.conceptId),
            onDrop: (e: DragEvent<HTMLDivElement>) => p.onFolderDrop(e, row.conceptId),
          }
        : {}
    return (
      <div
        {...common}
        {...folderProps}
        aria-expanded={open}
        aria-label={
          isRoot ? `${name} map` : `${name} folder, ${row.count} ${row.count === 1 ? 'file' : 'files'}`
        }
        onClick={() => p.onSelect(row)}
        onDoubleClick={() => p.onToggle(row, !open)}
        className={cn(
          base,
          'border-b border-line/60',
          p.dropHover && 'bg-blue-50 ring-2 ring-blue-500 ring-inset hover:bg-blue-50',
        )}
      >
        <div className="flex min-w-0 items-center gap-2" style={{ paddingLeft: indent(row.depth) - 16 }}>
          <button
            type="button"
            tabIndex={-1}
            aria-label={`${open ? 'Collapse' : 'Expand'} ${name} folder`}
            onClick={(e) => {
              e.stopPropagation()
              p.onToggle(row, !open)
            }}
            className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm text-mist-700 transition-colors hover:bg-mist-200 hover:text-ink"
          >
            <ChevronRight
              className={cn('size-4 transition-transform duration-160 ease-out', open && 'rotate-90')}
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </button>
          <FolderIcon
            className={cn('size-[18px] shrink-0', isRoot ? 'text-mist-700' : 'text-blue-600')}
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span className="truncate font-bold text-ink">{name}</span>
          {row.kind === 'folder' && <Count value={row.count} aria-hidden="true" />}
          {p.dropHover && (
            <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-sm bg-blue-600 px-2 text-xs font-bold text-white">
              <Link2 className="size-3.5" strokeWidth={2} aria-hidden="true" />
              Link here
            </span>
          )}
        </div>
        <span className="truncate text-xs text-ink-muted">{isRoot ? 'Knowledge map' : 'Concept'}</span>
        <span aria-hidden="true" />
      </div>
    )
  }

  if (row.kind === 'empty') return <EmptyBranchRow {...p} row={row} common={common} base={base} />

  // file row
  const f = row.file
  const here = p.view.conceptById.get(row.conceptId)?.name ?? ''
  const others = f.conceptIds
    .filter((id) => id !== row.conceptId)
    .map((id) => p.view.conceptById.get(id)?.name)
    .filter((n): n is string => !!n)
  return (
    <div
      {...common}
      data-concept-id={row.conceptId}
      data-path={row.path}
      data-new={p.isNew || undefined}
      aria-label={`Open ${f.name} from ${here}${f.conceptIds.length > 1 ? `, linked to ${f.conceptIds.length} concepts` : ''}${f.locked ? ', locked' : ''}`}
      draggable
      title={`Open ${f.name} · Drag onto a concept to link`}
      onDragStart={(e) => setDragPaths(e.nativeEvent, [row.path])}
      onClick={() => p.onOpenFile(row)}
      className={cn(base, 'cursor-pointer active:cursor-grabbing')}
    >
      {p.isNew && (
        <motion.span
          key={p.newAt}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-blue-100"
          initial={{ opacity: 1 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 1.2, ease: 'easeOut' }}
        />
      )}
      <div
        className="relative flex min-w-0 items-center gap-2.5"
        style={{ paddingLeft: indent(row.depth) + 8 }}
      >
        <FileIcon kind={f.kind} size={28} missing={f.missing} locked={f.locked} />
        <span className={cn('truncate', f.missing ? 'text-mist-700 line-through' : 'text-ink')}>
          {f.name}
        </span>
        {f.conceptIds.length > 1 && (
          <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-sm bg-blue-50 px-1.5 text-xs font-bold text-blue-700">
            <Link2 className="size-3.5" strokeWidth={2} aria-hidden="true" />
            {f.conceptIds.length} concepts
          </span>
        )}
        {p.isNew && (
          <span className="shrink-0 rounded-sm bg-blue-600 px-1.5 py-0.5 text-xs leading-4 font-bold text-white">
            New
          </span>
        )}
        {f.blurPreview && (
          <NotebookPen
            className="size-3.5 shrink-0 text-mist-700"
            strokeWidth={1.75}
            role="img"
            aria-label="Personal note"
          />
        )}
      </div>
      <span className="relative flex min-w-0 items-center gap-2 text-xs text-ink-muted">
        {row.label && (
          <span className="shrink-0 rounded-sm border border-mist-300 bg-surface px-1.5 leading-5 text-mist-800">
            {row.label}
          </span>
        )}
        <span className="truncate" title={others.length ? `Also in ${others.join(' · ')}` : undefined}>
          {others.length ? `Also in ${others.join(' · ')}` : here}
        </span>
      </span>
      <span className="relative text-xs text-ink-muted tabular-nums" title={formatDate(f.modified)}>
        {f.missing ? 'Missing' : formatRelative(f.modified)}
      </span>
    </div>
  )
})

function EmptyBranchRow(
  p: TreeRowProps & { row: EmptyRowData; common: Record<string, unknown>; base: string },
) {
  return (
    <div
      {...p.common}
      data-concept-id={p.row.conceptId}
      aria-label={`No files yet in ${p.row.conceptName}. Press Enter to add a file.`}
      className={cn(p.base, 'text-xs')}
    >
      <div className="flex items-center gap-3" style={{ paddingLeft: indent(p.row.depth) + 8 }}>
        <span className="text-ink-muted">No files yet</span>
        <Button
          variant="ghost"
          size="sm"
          tabIndex={-1}
          className="h-7 px-2 text-xs"
          onClick={() => p.onAddFile(p.row.conceptId)}
        >
          <Plus aria-hidden="true" strokeWidth={1.75} />
          Add a file
        </Button>
      </div>
      <span aria-hidden="true" />
      <span aria-hidden="true" />
    </div>
  )
}
