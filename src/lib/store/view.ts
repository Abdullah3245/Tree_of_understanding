// src/lib/store/view.ts — the single derived layer every screen reads. Demo mode is applied here and nowhere else.
import { buildHierarchy } from '@/lib/graph/hierarchy'
import { toWorkspaceFile } from '@/lib/model/paths'
import type {
  Concept,
  ConceptEdge,
  ConceptMap,
  FileEntry,
  FilePath,
  FileRecord,
  Id,
  MapStats,
  TouIndex,
  Unit,
  WorkspaceFile,
  WorkspaceView,
} from '@/lib/model/types'

export const DEMO_STUDENT_NAME = 'Demo Student'
export interface ViewInput {
  index: TouIndex
  files: readonly WorkspaceFile[]
  demoMode: boolean
  studentName: string
  /** Password-locked files unlocked in this tab (store `unlockedFiles`). */
  unlocked?: ReadonlySet<FilePath>
}
const NONE: ReadonlySet<FilePath> = new Set()

function group<T>(items: readonly T[], key: (t: T) => Id): Map<Id, T[]> {
  const out = new Map<Id, T[]>()
  for (const it of items) {
    const k = key(it)
    const list = out.get(k)
    if (list) list.push(it)
    else out.set(k, [it])
  }
  return out
}

// FileEntry identity is reused while its inputs are unchanged, so memo()-ed rows do not re-render after unrelated commits.
type Cached = {
  rec: FileRecord | undefined
  concepts: readonly Concept[]
  demo: boolean
  open: boolean
  entry: FileEntry
}
const entryCache = new WeakMap<WorkspaceFile, Cached>()
let missingCache = new Map<FilePath, { rec: FileRecord; file: WorkspaceFile }>()

function makeEntry(
  file: WorkspaceFile,
  rec: FileRecord | undefined,
  conceptMap: Map<Id, Id>,
  demo: boolean,
  missing: boolean,
  open: boolean,
): FileEntry {
  const links = rec ? rec.links.filter((l) => conceptMap.has(l.conceptId)) : []
  const conceptIds = links.map((l) => l.conceptId)
  const note = !!rec?.note
  return {
    ...file,
    links,
    conceptIds,
    mapIds: [...new Set(conceptIds.map((c) => conceptMap.get(c)!))],
    starred: !!rec?.starred,
    private: !!rec?.private,
    note,
    missing,
    blurPreview: demo && note,
    hasLock: !!rec?.lock,
    locked: !!rec?.lock && !open,
  }
}

export function buildView({
  index,
  files,
  demoMode,
  studentName,
  unlocked = NONE,
}: ViewInput): WorkspaceView {
  const conceptMap = new Map(index.concepts.map((c) => [c.id, c.mapId]))
  const onDisk = new Set<FilePath>()
  const all: FileEntry[] = []
  let hiddenCount = 0
  const push = (file: WorkspaceFile, rec: FileRecord | undefined, missing: boolean) => {
    if (demoMode && rec?.private) {
      hiddenCount++
      return
    } // ← the one place private files are removed
    const open = !!rec?.lock && unlocked.has(file.path)
    const hit = entryCache.get(file)
    if (
      hit &&
      hit.rec === rec &&
      hit.concepts === index.concepts &&
      hit.demo === demoMode &&
      hit.open === open
    ) {
      all.push(hit.entry)
      return
    }
    const entry = makeEntry(file, rec, conceptMap, demoMode, missing, open)
    entryCache.set(file, { rec, concepts: index.concepts, demo: demoMode, open, entry })
    all.push(entry)
  }
  for (const f of files) {
    onDisk.add(f.path)
    push(f, index.files[f.path], false)
  }
  const nextMissing = new Map<FilePath, { rec: FileRecord; file: WorkspaceFile }>()
  for (const [path, rec] of Object.entries(index.files)) {
    if (onDisk.has(path)) continue
    const prev = missingCache.get(path)
    const file = prev && prev.rec === rec ? prev.file : toWorkspaceFile(path, rec.size, rec.modified)
    nextMissing.set(path, { rec, file })
    push(file, rec, true)
  }
  missingCache = nextMissing
  all.sort((a, b) =>
    a.path.toLowerCase() < b.path.toLowerCase() ? -1 : a.path.toLowerCase() > b.path.toLowerCase() ? 1 : 0,
  )

  const filesByConcept = new Map<Id, FileEntry[]>()
  for (const e of all)
    for (const c of e.conceptIds) {
      const list = filesByConcept.get(c)
      if (list) list.push(e)
      else filesByConcept.set(c, [e])
    }
  const conceptsByMap = group<Concept>(index.concepts, (c) => c.mapId)
  const edgesByMap = group<ConceptEdge>(index.edges, (e) => e.mapId)
  const unitsByMap = group<Unit>(index.units, (u) => u.mapId)
  const fileCountByConcept = new Map<Id, number>(
    index.concepts.map((c) => [c.id, filesByConcept.get(c.id)?.length ?? 0]),
  )
  const statsByMap = new Map<Id, MapStats>()
  const hierarchyByMap = new Map<Id, ReturnType<typeof buildHierarchy>>()
  for (const m of index.maps) {
    const concepts = conceptsByMap.get(m.id) ?? [],
      edges = edgesByMap.get(m.id) ?? []
    const distinct = new Set<FilePath>()
    let links = 0
    for (const c of concepts)
      for (const f of filesByConcept.get(c.id) ?? []) {
        distinct.add(f.path)
        links++
      }
    statsByMap.set(m.id, { concepts: concepts.length, edges: edges.length, files: distinct.size, links })
    hierarchyByMap.set(m.id, buildHierarchy(concepts, edges))
  }
  return {
    demo: demoMode,
    displayName: demoMode ? DEMO_STUDENT_NAME : studentName,
    files: all,
    fileByPath: new Map(all.map((e) => [e.path, e])),
    filesByConcept,
    unlinked: all.filter((e) => !e.missing && e.conceptIds.length === 0),
    missing: all.filter((e) => e.missing),
    starred: all.filter((e) => e.starred),
    hiddenCount,
    maps: [...index.maps].sort((a, b) => Number(!!b.starred) - Number(!!a.starred)),
    mapById: new Map<Id, ConceptMap>(index.maps.map((m) => [m.id, m])),
    conceptById: new Map(index.concepts.map((c) => [c.id, c])),
    unitById: new Map(index.units.map((u) => [u.id, u])),
    conceptsByMap,
    edgesByMap,
    unitsByMap,
    fileCountByConcept,
    statsByMap,
    hierarchyByMap,
  }
}

/** Memoised on the five input references: same inputs → the very same WorkspaceView object (required by Zustand v5 selectors). */
let last: { input: ViewInput; view: WorkspaceView } | null = null
export function selectView(state: {
  index: TouIndex
  scan: { files: readonly WorkspaceFile[] }
  prefs: { demoMode: boolean; studentName: string }
  unlockedFiles?: ReadonlySet<FilePath>
}): WorkspaceView {
  const input: ViewInput = {
    index: state.index,
    files: state.scan.files,
    demoMode: state.prefs.demoMode,
    studentName: state.prefs.studentName,
    unlocked: state.unlockedFiles ?? NONE,
  }
  if (
    last &&
    last.input.index === input.index &&
    last.input.files === input.files &&
    last.input.demoMode === input.demoMode &&
    last.input.studentName === input.studentName &&
    last.input.unlocked === input.unlocked
  )
    return last.view
  last = { input, view: buildView(input) }
  return last.view
}
