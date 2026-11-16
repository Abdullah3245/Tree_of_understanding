import { useCallback, useMemo, useState, type DragEvent } from 'react'
import { House, Link2, Network, SearchX, Upload } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { AnimatedNumber } from '@/components/ui/animated-number'
import { Banner } from '@/components/ui/banner'
import { Button } from '@/components/ui/button'
import { EmptyState, emptyFromCopy } from '@/components/ui/empty-state'
import { ProofLine } from '@/components/ui/proof-line'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { FilePanel } from '@/features/file'
import {
  allExpandKeys,
  DEFAULT_FOLDER_SORT,
  expandKey,
  flattenFolderRows,
  FOLDER_KIND_OPTIONS,
  ROOT_KEY,
  type FileRowData,
  type FolderKindFilter,
  type FolderRow,
  type FolderRowData,
  type FolderSort,
  type FolderSortKey,
  type RootRow,
} from '@/features/folders/flattenFolderRows'
import { FolderTree } from '@/features/folders/FolderTree'
import { openShellDialog } from '@/features/home/shell'
import { EMPTY, PROOF, TAGLINE, TOAST } from '@/lib/copy'
import { acceptDrag, collectDrop, resolveDrop } from '@/lib/fs/drop'
import type { FilePath, Id } from '@/lib/model/types'
import { workspace } from '@/lib/persist'
import { useAppStore } from '@/lib/store'
import { actions, useMapStats, useView } from '@/lib/store/hooks'

export interface FoldersScreenProps {
  mapId: Id
}

const NO_EXPANDED: Record<string, boolean> = {}

/**
 * Folders (plan 60 §6.3, R12, R7b, R8): the same knowledge as the map, as folders generated from the concept hierarchy.
 * A file linked to three concepts appears in three folders; the totals are the map's own (D18). Files open in a side
 * panel without leaving Folders; dropping a file on a folder opens the relationship popover, and the map updates at
 * once because both read one store.
 */
export function FoldersScreen({ mapId }: FoldersScreenProps) {
  const view = useView()
  const map = view.mapById.get(mapId)
  if (!map) return <MissingMap />
  return <FoldersForMap key={mapId} mapId={mapId} />
}

function FoldersForMap({ mapId }: FoldersScreenProps) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const view = useView()
  const map = view.mapById.get(mapId)!
  const stats = useMapStats(mapId)
  const expanded = useAppStore((s) => s.local.expanded ?? NO_EXPANDED)
  const loading = useAppStore((s) => !s.booted || (s.scan.status === 'scanning' && s.scan.files.length === 0))
  const lastLinked = useAppStore((s) => s.lastLinked)
  const dropTarget = useAppStore((s) => (s.dropTarget?.kind === 'folder' ? s.dropTarget.id : null))

  const [kind, setKind] = useState<FolderKindFilter>('all')
  const [sort, setSort] = useState<FolderSort>(DEFAULT_FOLDER_SORT)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)

  const concepts = view.conceptsByMap.get(mapId)
  const hierarchy = view.hierarchyByMap.get(mapId)
  const { rows, filtered, matchedFiles, matchedLinks } = useMemo(
    () =>
      flattenFolderRows({
        mapId,
        mapName: map.name,
        concepts: concepts ?? [],
        hierarchy,
        filesByConcept: view.filesByConcept,
        expanded,
        kind,
        sort,
      }),
    [mapId, map.name, concepts, hierarchy, view.filesByConcept, expanded, kind, sort],
  )

  // ?file= opens the side panel; a file Demo mode hides (or that no longer exists) is ignored.
  const fileParam = params.get('file')
  const openPath: FilePath | null = fileParam && view.fileByPath.has(fileParam) ? fileParam : null
  const selectedRow = rows.find((r) => r.key === selectedKey)
  const selectedFolder = selectedRow?.kind === 'folder' ? selectedRow : null

  const setFile = useCallback(
    (path: FilePath | null) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.set('view', 'folders')
          if (path) next.set('file', path)
          else next.delete('file')
          return next
        },
        { replace: false },
      ),
    [setParams],
  )

  const onSelect = useCallback((row: FolderRow) => setSelectedKey(row.key), [])
  const onToggle = useCallback(
    (row: RootRow | FolderRowData, open: boolean) =>
      actions().setExpanded(expandKey(mapId, row.kind === 'root' ? ROOT_KEY : row.conceptId), open),
    [mapId],
  )
  const onOpenFile = useCallback(
    (row: FileRowData) => {
      setSelectedKey(row.key)
      actions().recordOpened(row.path)
      setFile(row.path)
    },
    [setFile],
  )
  const onAddFile = useCallback((conceptId: Id) => openShellDialog({ kind: 'addFiles', conceptId }), [])
  const onSort = useCallback(
    (key: FolderSortKey) =>
      setSort((s) =>
        s.key === key
          ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
          : { key, dir: key === 'name' ? 'asc' : 'desc' },
      ),
    [],
  )

  // R7b: file rows → folder rows. The DataTransfer is read synchronously in the drop handler (collectDrop), then the
  // drop is resolved against the workspace and the relationship popover opens anchored at the drop point.
  const onFolderDragOver = useCallback((e: DragEvent<HTMLElement>, conceptId: Id) => {
    if (!acceptDrag(e.nativeEvent)) return
    actions().setDropTarget({ kind: 'folder', id: conceptId })
  }, [])
  const onFolderDragLeave = useCallback((e: DragEvent<HTMLElement>, conceptId: Id) => {
    const related = e.relatedTarget as Node | null
    if (related && e.currentTarget.contains(related)) return
    const current = useAppStore.getState().dropTarget
    if (current?.kind === 'folder' && current.id === conceptId) actions().setDropTarget(null)
  }, [])
  const onFolderDrop = useCallback((e: DragEvent<HTMLElement>, conceptId: Id) => {
    const drop = collectDrop(e.nativeEvent) // synchronous: the DataTransfer empties when this handler returns
    actions().setDropTarget(null)
    const rect = e.currentTarget.getBoundingClientRect()
    const anchor = { x: Math.round(e.clientX || rect.left + 160), y: Math.round(rect.bottom) }
    void (async () => {
      const state = useAppStore.getState()
      let provider: ReturnType<typeof workspace.provider>
      try {
        provider = workspace.provider()
      } catch {
        return
      }
      const { files } = await resolveDrop(drop, provider, state.scan.byPath)
      if (files.length === 0) return
      const linkedHere = (path: FilePath) =>
        state.index.files[path]?.links.some((l) => l.conceptId === conceptId) ?? false
      if (files.every((f) => f.status === 'inside' && linkedHere(f.path))) {
        actions().pushToast({ kind: 'info', message: TOAST.alreadyLinked })
        return
      }
      actions().proposeLink(files, conceptId, anchor)
    })()
  }, [])

  const allKeys = useMemo(() => allExpandKeys(mapId, concepts ?? []), [mapId, concepts])
  const anyCollapsed = allKeys.some((k) => expanded[k] === false)
  const toggleAll = () => {
    const set = actions().setExpanded
    if (anyCollapsed) for (const k of allKeys) set(k, true)
    else for (const k of allKeys) if (!k.endsWith(`/${ROOT_KEY}`)) set(k, false)
  }

  const noConcepts = (concepts?.length ?? 0) === 0
  const filteredEmpty = filtered && matchedLinks === 0
  const placeholder = loading ? (
    <FolderSkeleton />
  ) : noConcepts ? (
    <EmptyState
      {...emptyFromCopy(EMPTY.folders)}
      size="page"
      action={<Button onClick={() => navigate(`/map/${mapId}`)}>{EMPTY.folders.action}</Button>}
    />
  ) : filteredEmpty ? (
    <EmptyState
      {...emptyFromCopy(EMPTY.foldersFiltered)}
      size="page"
      icon={SearchX}
      action={
        <Button variant="secondary" onClick={() => setKind('all')}>
          {EMPTY.foldersFiltered.action}
        </Button>
      }
    />
  ) : undefined

  const files = filtered ? matchedFiles : stats.files
  const links = filtered ? matchedLinks : stats.links
  const filesWord = filtered
    ? files === 1
      ? 'file matches your filters'
      : 'files match your filters'
    : `${files === 1 ? 'file' : 'files'} in this map`
  const placesWord = links === 1 ? 'place' : 'places'

  return (
    // flex-1 + min-h-0 give the column a definite height inside the route's flex column, so the tree's scroller (not
    // <main>) scrolls and the virtual list keeps only the visible rows in the DOM (R8).
    <div data-screen="folders" className="flex h-full min-h-0 w-full flex-1">
      <div className="flex min-w-0 flex-1 flex-col gap-5 px-10 pt-8 pb-6">
        <header className="flex items-end justify-between gap-6">
          <div className="min-w-0">
            <h1 className="truncate font-display text-4xl text-ink">
              {map.name}
              <span className="text-mist-600"> / Folders</span>
            </h1>
            <p className="mt-2 text-base text-ink-muted">
              Follow your concepts, or browse one file at a time.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {selectedFolder && (
              <Button
                variant="ghost"
                onClick={() =>
                  navigate(`/map/${mapId}?concept=${encodeURIComponent(selectedFolder.conceptId)}`)
                }
              >
                <Network aria-hidden="true" strokeWidth={1.75} />
                View on map
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => openShellDialog({ kind: 'addFiles', conceptId: selectedFolder?.conceptId })}
            >
              <Upload aria-hidden="true" strokeWidth={1.75} />
              {selectedFolder ? `Add files to ${selectedFolder.name}` : 'Add files'}
            </Button>
          </div>
        </header>

        <Banner tone="info" icon={Link2} title={TAGLINE.folders}>
          <p>
            <ProofLine text={PROOF.folders.text} highlight={PROOF.folders.highlight} />
          </p>
        </Banner>

        <div className="flex items-center justify-between gap-4">
          {/* The rolling numbers briefly hold the old and new value, so assistive tech reads the plain sentence instead. */}
          <p className="text-sm text-ink-muted" data-testid="folders-total" aria-hidden="true">
            <strong className="font-bold text-ink tabular-nums">
              <AnimatedNumber value={files} />
            </strong>{' '}
            {filesWord} · in{' '}
            <strong className="font-bold text-ink tabular-nums">
              <AnimatedNumber value={links} />
            </strong>{' '}
            {placesWord}
          </p>
          <p className="sr-only" data-testid="folders-total-live" aria-live="polite">
            {`${files} ${filesWord} · in ${links} ${placesWord}`}
          </p>
          <div className="flex items-center gap-2">
            <Select value={kind} onValueChange={(v) => setKind(v as FolderKindFilter)}>
              <SelectTrigger size="sm" className="w-48" aria-label="Filter folder files by type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                {FOLDER_KIND_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="ghost" size="sm" onClick={toggleAll} disabled={noConcepts}>
              {anyCollapsed ? 'Expand all' : 'Collapse all'}
            </Button>
          </div>
        </div>

        <FolderTree
          rows={rows}
          mapName={map.name}
          view={view}
          selectedKey={selectedKey}
          openPath={openPath}
          sort={sort}
          onSort={onSort}
          onSelect={onSelect}
          onToggle={onToggle}
          onOpenFile={onOpenFile}
          onAddFile={onAddFile}
          dropTargetId={dropTarget}
          onFolderDragOver={onFolderDragOver}
          onFolderDragLeave={onFolderDragLeave}
          onFolderDrop={onFolderDrop}
          newLink={lastLinked}
          placeholder={placeholder}
        />
      </div>

      {openPath && (
        <aside
          aria-label="File details"
          className="w-(--panel-w) shrink-0 scroll-thin overflow-y-auto border-l border-line bg-surface"
        >
          <FilePanel key={openPath} path={openPath} onBack={() => setFile(null)} />
        </aside>
      )}
    </div>
  )
}

function FolderSkeleton() {
  return (
    <SkeletonGroup label="Reading your folders…" className="flex flex-col">
      {Array.from({ length: 10 }, (_, i) => (
        <div key={i} className="flex h-12 items-center gap-3 border-b border-line/60 px-4">
          <Skeleton className="size-7 shrink-0 rounded-sm" style={{ marginLeft: (i % 3) * 20 }} />
          <Skeleton className="h-3" style={{ width: `${32 + ((i * 17) % 28)}%` }} />
        </div>
      ))}
    </SkeletonGroup>
  )
}

function MissingMap() {
  return (
    <EmptyState
      size="page"
      icon={Network}
      title="This map no longer exists."
      body="It may have been deleted, or the link points to another workspace."
      action={
        <Button asChild>
          <Link to="/">
            <House aria-hidden="true" strokeWidth={1.75} />
            Go home
          </Link>
        </Button>
      }
    />
  )
}
