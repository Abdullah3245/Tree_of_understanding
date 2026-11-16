// src/features/folders/flattenFolderRows.ts — the Folders tree (R12) as a flat list of rows for the virtual list (R8).
// Pure: everything comes from the WorkspaceView, so Demo mode, the map's counts and the tree always agree.
//   folder rows  = the map's concepts, nested by the derived hierarchy (parent = `from` of the first incoming edge)
//   file rows    = one per file→concept link, so a file linked to 3 concepts appears under 3 folders
//   Σ file rows  = statsByMap.links; distinct file paths = statsByMap.files (D18)
import type { Concept, FileEntry, FileKind, FilePath, Hierarchy, Id, WorkspaceView } from '@/lib/model/types'

export type FolderKindFilter = 'all' | 'pdf' | 'markdown' | 'pptx' | 'docx' | 'image'
export const FOLDER_KIND_OPTIONS: ReadonlyArray<{ value: FolderKindFilter; label: string }> = [
  { value: 'all', label: 'All file types' },
  { value: 'pdf', label: 'PDF documents' },
  { value: 'markdown', label: 'Markdown notes' },
  { value: 'pptx', label: 'Presentations' },
  { value: 'docx', label: 'Word documents' },
  { value: 'image', label: 'Images' },
]

export type FolderSortKey = 'name' | 'modified'
export interface FolderSort {
  key: FolderSortKey
  dir: 'asc' | 'desc'
}
export const DEFAULT_FOLDER_SORT: FolderSort = { key: 'name', dir: 'asc' }

interface RowBase {
  /** Stable, unique within the list (React key, virtual item key, DOM id). */
  key: string
  /** Indent step: root 0, top-level concepts 1, … */
  depth: number
  /** aria-level (1-based). */
  level: number
  posinset: number
  setsize: number
}
export interface RootRow extends RowBase {
  kind: 'root'
  mapId: Id
  name: string
  expanded: boolean
}
export interface FolderRowData extends RowBase {
  kind: 'folder'
  conceptId: Id
  name: string
  /** Files linked to this concept (filesByConcept length, unfiltered): equals the node's file count on the map. */
  count: number
  expanded: boolean
  /** Has something to show when opened (files, sub-folders or the "No files yet" line). */
  expandable: boolean
}
export interface FileRowData extends RowBase {
  kind: 'file'
  conceptId: Id
  path: FilePath
  file: FileEntry
  /** The relationship label of THIS link (file → this folder's concept). */
  label: string
}
export interface EmptyRowData extends RowBase {
  kind: 'empty'
  conceptId: Id
  conceptName: string
}
export type FolderRow = RootRow | FolderRowData | FileRowData | EmptyRowData

export interface FlattenInput {
  mapId: Id
  mapName: string
  concepts: readonly Concept[]
  hierarchy: Hierarchy | undefined
  filesByConcept: ReadonlyMap<Id, readonly FileEntry[]>
  /** WorkspaceLocal.expanded: key `${mapId}/${conceptId}` (root: `${mapId}/${ROOT_KEY}`); absent = open. */
  expanded?: Readonly<Record<string, boolean>>
  kind?: FolderKindFilter
  sort?: FolderSort
  /** Ignore `expanded` and open every branch (Lab R12, "Expand all" previews). */
  allOpen?: boolean
  /** Leave out the map's root row (its children then sit at depth 0, level 1). */
  withoutRoot?: boolean
}
export interface FlattenResult {
  rows: FolderRow[]
  /** True while a kind filter narrows the tree. */
  filtered: boolean
  /** Distinct files that pass the filter (whether or not their folder is open). */
  matchedFiles: number
  /** File→concept links that pass the filter = file rows with every branch open. */
  matchedLinks: number
}

export const ROOT_KEY = '__root'
export const expandKey = (mapId: Id, conceptId: Id | typeof ROOT_KEY): string => `${mapId}/${conceptId}`

export const matchesKind = (kind: FileKind, filter: FolderKindFilter): boolean =>
  filter === 'all' || kind === filter

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
export function compareFiles(a: FileEntry, b: FileEntry, sort: FolderSort): number {
  const byName = collator.compare(a.name, b.name)
  const primary = sort.key === 'name' ? byName : a.modified - b.modified
  const signed = sort.dir === 'asc' ? primary : -primary
  return signed || byName || collator.compare(a.path, b.path)
}

export function flattenFolderRows(input: FlattenInput): FlattenResult {
  const {
    mapId,
    mapName,
    concepts,
    hierarchy,
    filesByConcept,
    expanded = {},
    kind = 'all',
    sort = DEFAULT_FOLDER_SORT,
    allOpen = false,
    withoutRoot = false,
  } = input
  const filtered = kind !== 'all'
  const byId = new Map(concepts.map((c) => [c.id, c]))
  const isOpen = (key: string) => allOpen || expanded[key] !== false

  // Files per concept that pass the filter, in display order (computed once per concept).
  const shown = new Map<Id, FileEntry[]>()
  const distinct = new Set<FilePath>()
  let matchedLinks = 0
  for (const c of concepts) {
    const list = (filesByConcept.get(c.id) ?? []).filter((f) => matchesKind(f.kind, kind))
    list.sort((a, b) => compareFiles(a, b, sort))
    shown.set(c.id, list)
    matchedLinks += list.length
    for (const f of list) distinct.add(f.path)
  }

  const childrenOf = (id: Id): Id[] => (hierarchy?.childrenOf.get(id) ?? []).filter((k) => byId.has(k))
  const roots: Id[] = hierarchy ? hierarchy.roots.filter((id) => byId.has(id)) : concepts.map((c) => c.id) // no hierarchy yet: every concept is a top-level folder

  // With a filter, a branch stays only when something below it matches (memoised, cycle-safe).
  const keep = new Map<Id, boolean>()
  const branchMatches = (id: Id, seen: Set<Id> = new Set()): boolean => {
    const known = keep.get(id)
    if (known !== undefined) return known
    if (seen.has(id)) return false
    seen.add(id)
    const hit = (shown.get(id)?.length ?? 0) > 0 || childrenOf(id).some((k) => branchMatches(k, seen))
    keep.set(id, hit)
    return hit
  }
  const visible = (ids: Id[]) => (filtered ? ids.filter((id) => branchMatches(id)) : ids)

  const rows: FolderRow[] = []
  const baseDepth = withoutRoot ? 0 : 1
  const placed = new Set<Id>()

  const pushChildren = (conceptId: Id, depth: number) => {
    const files = shown.get(conceptId) ?? []
    const kids = visible(childrenOf(conceptId)).filter((k) => !placed.has(k))
    const showEmpty = !filtered && files.length === 0 && kids.length === 0
    const setsize = files.length + kids.length + (showEmpty ? 1 : 0)
    let pos = 0
    for (const file of files) {
      const link = file.links.find((l) => l.conceptId === conceptId)
      rows.push({
        kind: 'file',
        key: `file:${conceptId}:${file.path}`,
        conceptId,
        path: file.path,
        file,
        label: link?.label ?? '',
        depth,
        level: depth + 1,
        posinset: ++pos,
        setsize,
      })
    }
    for (const kid of kids) pushFolder(kid, depth, ++pos, setsize)
    if (showEmpty) {
      rows.push({
        kind: 'empty',
        key: `empty:${conceptId}`,
        conceptId,
        conceptName: byId.get(conceptId)?.name ?? '',
        depth,
        level: depth + 1,
        posinset: pos + 1,
        setsize,
      })
    }
  }

  function pushFolder(conceptId: Id, depth: number, posinset: number, setsize: number) {
    const concept = byId.get(conceptId)
    if (!concept || placed.has(conceptId)) return
    placed.add(conceptId)
    const key = expandKey(mapId, conceptId)
    const open = isOpen(key)
    rows.push({
      kind: 'folder',
      key: `folder:${conceptId}`,
      conceptId,
      name: concept.name,
      count: filesByConcept.get(conceptId)?.length ?? 0,
      expanded: open,
      expandable: true,
      depth,
      level: depth + 1,
      posinset,
      setsize,
    })
    if (open) pushChildren(conceptId, depth + 1)
    else for (const id of descendants(conceptId)) placed.add(id) // collapsed: never re-home a hidden child at the top
  }

  function descendants(id: Id): Id[] {
    const out: Id[] = []
    const stack = [...childrenOf(id)]
    while (stack.length) {
      const next = stack.pop()!
      if (out.includes(next)) continue
      out.push(next)
      stack.push(...childrenOf(next))
    }
    return out
  }

  const top = visible(roots)
  if (withoutRoot) {
    top.forEach((id, i) => pushFolder(id, baseDepth, i + 1, top.length))
  } else {
    const rootKey = expandKey(mapId, ROOT_KEY)
    const rootOpen = isOpen(rootKey)
    rows.push({
      kind: 'root',
      key: 'root',
      mapId,
      name: mapName,
      expanded: rootOpen,
      depth: 0,
      level: 1,
      posinset: 1,
      setsize: 1,
    })
    if (rootOpen) top.forEach((id, i) => pushFolder(id, baseDepth, i + 1, top.length))
  }

  return { rows, filtered, matchedFiles: distinct.size, matchedLinks }
}

/** Every folder key of a map, root included: what "Expand all" / "Collapse all" writes. */
export function allExpandKeys(mapId: Id, concepts: readonly Concept[]): string[] {
  return [expandKey(mapId, ROOT_KEY), ...concepts.map((c) => expandKey(mapId, c.id))]
}

/** The Lab's R12 shape (src/features/lab/adapters.ts LabFolderRow): every branch open, no root row, no empty lines. */
export type LabFolderRowShape =
  { kind: 'folder'; conceptId: Id } | { kind: 'file'; conceptId: Id; path: FilePath }
export function folderRowsForLab(view: WorkspaceView, mapId: Id): LabFolderRowShape[] {
  const { rows } = flattenFolderRows({
    mapId,
    mapName: view.mapById.get(mapId)?.name ?? '',
    concepts: view.conceptsByMap.get(mapId) ?? [],
    hierarchy: view.hierarchyByMap.get(mapId),
    filesByConcept: view.filesByConcept,
    allOpen: true,
    withoutRoot: true,
  })
  const out: LabFolderRowShape[] = []
  for (const r of rows) {
    if (r.kind === 'folder') out.push({ kind: 'folder', conceptId: r.conceptId })
    else if (r.kind === 'file') out.push({ kind: 'file', conceptId: r.conceptId, path: r.path })
  }
  return out
}
