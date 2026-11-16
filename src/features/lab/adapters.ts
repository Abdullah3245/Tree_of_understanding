// src/features/lab/adapters.ts — the ONLY file of the Lab that imports another feature area.
// Each member is bound to the real function of the area that owns it (search, graph, folders), so the Lab measures
// exactly the code the screens run. `unwiredAdapters` keeps the "not wired" stand-ins: a check that meets one reports
// "skipped: … is not wired", never a pass (checks.test.ts proves it).
import { folderRowsForLab } from '@/features/folders/flattenFolderRows'
import { buildGraph, focusSet } from '@/lib/graph/focus'
import type { FilePath, Id } from '@/lib/model/types'
import { labIndexStatus, labReindex, labSearch, labSuggest } from '@/lib/search'
import { selectView, useAppStore } from '@/lib/store'

export type LabDepth = 1 | 2 | 'all'
export type LabFolderRow = { kind: 'folder'; conceptId: Id } | { kind: 'file'; conceptId: Id; path: FilePath }
export interface LabIndexStatus {
  state: 'idle' | 'indexing' | 'ready' | 'error'
  indexed: number // files whose text is in the search index
  total: number // files the workspace lists
}

export interface LabAdapters {
  /** R9. EVERY file that matches `query` (free text and tokens, exactly as typed in the search field), best match first.
   *  Demo mode already applied. Must go through the same code path as the search field. */
  search(query: string): Promise<FilePath[]>
  /** R8 / R9. Current state of the search index of the open workspace. */
  indexStatus(): LabIndexStatus
  /** R8. Throws away the extracted text and the search index of the open workspace, extracts every file again and
   *  rebuilds the index. Resolves when the index is ready. This is "the first index of the folder". */
  reindex(): Promise<void>
  /** R10. The top suggested concept for a file, from its extracted text (TF-IDF, on this device), or null. */
  suggest(path: FilePath): Promise<Id | null>
  /** R6. Ids of the concepts that stay bright when `conceptId` is selected at `depth`. */
  focusSet(mapId: Id, conceptId: Id, depth: LabDepth): ReadonlySet<Id>
  /** R12. The rows of the Folders tree of a map with every branch open, top to bottom, without the map's root row. */
  folderRows(mapId: Id): LabFolderRow[]
}

export class AdapterNotWired extends Error {
  constructor(readonly adapter: keyof LabAdapters) {
    super(`Lab adapter "${adapter}" is not wired`)
    this.name = 'AdapterNotWired'
  }
}
const notWired = (adapter: keyof LabAdapters) => (): never => {
  throw new AdapterNotWired(adapter)
}

/** Every member unbound: what a check sees before an area exposes its function. */
export const unwiredAdapters: LabAdapters = {
  search: notWired('search'),
  indexStatus: notWired('indexStatus'),
  reindex: notWired('reindex'),
  suggest: notWired('suggest'),
  focusSet: notWired('focusSet'),
  folderRows: notWired('folderRows'),
}

const view = () => selectView(useAppStore.getState())

/** The live bindings. */
export const labAdapters: LabAdapters = {
  // search area (W4): the same runSearch the search field uses, the same service the Unlinked inbox asks
  search: labSearch,
  indexStatus: labIndexStatus,
  reindex: labReindex,
  suggest: labSuggest,
  // map engine (W1): the focus set the map dims by, built from the same view the map renders
  focusSet(mapId, conceptId, depth) {
    const v = view()
    const hierarchy = v.hierarchyByMap.get(mapId)
    if (!hierarchy) return new Set<Id>()
    const graph = buildGraph(v.conceptsByMap.get(mapId) ?? [], v.edgesByMap.get(mapId) ?? [], hierarchy)
    return focusSet(graph, conceptId, depth).nodes
  },
  // Folders (W3): the rows the virtual tree renders, every branch open
  folderRows: (mapId) => folderRowsForLab(view(), mapId),
}
