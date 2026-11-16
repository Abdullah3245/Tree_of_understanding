import { beforeEach, describe, expect, it } from 'vitest'
import {
  allExpandKeys,
  expandKey,
  flattenFolderRows,
  folderRowsForLab,
  ROOT_KEY,
  type FileRowData,
  type FlattenInput,
  type FolderRow,
} from '@/features/folders/flattenFolderRows'
import { hydrateCourse } from '@/features/folders/test-utils'
import { BFS_NOTE_PATH } from '@/lib/sample/datasets/course'
import { createAppStore, selectView, type AppStore } from '@/lib/store'

const MAP = 'm_algorithms'
let store: AppStore

function inputFor(mapId = MAP, extra: Partial<FlattenInput> = {}): FlattenInput {
  const view = selectView(store.getState())
  return {
    mapId,
    mapName: view.mapById.get(mapId)!.name,
    concepts: view.conceptsByMap.get(mapId) ?? [],
    hierarchy: view.hierarchyByMap.get(mapId),
    filesByConcept: view.filesByConcept,
    expanded: store.getState().local.expanded,
    ...extra,
  }
}
const files = (rows: FolderRow[]) => rows.filter((r): r is FileRowData => r.kind === 'file')
const folders = (rows: FolderRow[]) => rows.filter((r) => r.kind === 'folder')

beforeEach(async () => {
  store = createAppStore()
  await hydrateCourse(store)
})

describe('flattenFolderRows', () => {
  it('builds folders from the concepts and one file row per link; totals equal the map stats (R12, D18)', () => {
    const view = selectView(store.getState())
    for (const map of view.maps) {
      const stats = view.statsByMap.get(map.id)!
      const { rows, matchedFiles, matchedLinks } = flattenFolderRows(inputFor(map.id))
      expect(rows[0]).toMatchObject({ kind: 'root', name: map.name, level: 1 })
      expect(folders(rows)).toHaveLength(stats.concepts)
      expect(files(rows)).toHaveLength(stats.links)
      expect(new Set(files(rows).map((r) => r.path)).size).toBe(stats.files)
      expect(matchedLinks).toBe(stats.links)
      expect(matchedFiles).toBe(stats.files)
    }
    const algo = flattenFolderRows(inputFor())
    expect(folders(algo.rows)).toHaveLength(8)
    expect(files(algo.rows)).toHaveLength(27)
  })

  it('nests folders by the derived hierarchy, files before sub-folders, with tree aria data', () => {
    const view = selectView(store.getState())
    const h = view.hierarchyByMap.get(MAP)!
    const { rows } = flattenFolderRows(inputFor())
    for (const row of folders(rows)) {
      if (row.kind !== 'folder') continue
      const parent = h.parentOf.get(row.conceptId)
      expect(row.depth).toBe((h.depthOf.get(row.conceptId) ?? 0) + 1)
      expect(row.level).toBe(row.depth + 1)
      if (parent) {
        const parentIndex = rows.findIndex((r) => r.kind === 'folder' && r.conceptId === parent)
        expect(parentIndex).toBeLessThan(rows.indexOf(row))
      }
      // the folder pill equals the node's file count on the map
      expect(row.count).toBe(view.fileCountByConcept.get(row.conceptId))
    }
    const bfs = rows.findIndex((r) => r.kind === 'folder' && r.conceptId === 'c_bfs')
    const bfsBlock = rows.slice(bfs + 1)
    const firstFolder = bfsBlock.findIndex((r) => r.kind === 'folder')
    expect(bfsBlock.slice(0, firstFolder).every((r) => r.kind === 'file')).toBe(true)
    // posinset / setsize are consistent inside every parent
    const siblings = rows.filter((r) => r.depth === 1)
    siblings.forEach((r, i) => {
      expect(r.posinset).toBe(i + 1)
      expect(r.setsize).toBe(siblings.length)
    })
  })

  it('shows a file once under every concept it is linked to, and updates after a link', () => {
    const before = files(flattenFolderRows(inputFor()).rows).filter((r) => r.path === BFS_NOTE_PATH)
    const linkedTo = selectView(store.getState()).fileByPath.get(BFS_NOTE_PATH)!.conceptIds
    expect(before.map((r) => r.conceptId).sort()).toEqual([...linkedTo].sort())

    store.getState().linkFile(BFS_NOTE_PATH, 'c_dijkstra', 'related to')
    const after = files(flattenFolderRows(inputFor()).rows).filter((r) => r.path === BFS_NOTE_PATH)
    expect(after).toHaveLength(before.length + 1)
    const dijkstra = after.find((r) => r.conceptId === 'c_dijkstra')!
    expect(dijkstra.label).toBe('related to')
    expect(dijkstra.file.conceptIds).toContain('c_dijkstra')
  })

  it('hides the descendants of a collapsed folder, and everything under a collapsed root', () => {
    store.getState().setExpanded(expandKey(MAP, 'c_bfs'), false)
    const { rows } = flattenFolderRows(inputFor())
    const bfs = rows.find((r) => r.kind === 'folder' && r.conceptId === 'c_bfs')!
    expect(bfs).toMatchObject({ expanded: false })
    expect(rows.some((r) => r.kind === 'folder' && r.conceptId === 'c_shortest')).toBe(false)
    expect(files(rows).some((r) => r.conceptId === 'c_bfs')).toBe(false)
    // allOpen ignores the stored state
    expect(files(flattenFolderRows(inputFor(MAP, { allOpen: true })).rows).length).toBe(27)

    store.getState().setExpanded(expandKey(MAP, ROOT_KEY), false)
    expect(flattenFolderRows(inputFor()).rows).toHaveLength(1)
  })

  it('filters by kind: keeps only branches with a match and counts the matches', () => {
    const view = selectView(store.getState())
    const all = flattenFolderRows(inputFor())
    const md = flattenFolderRows(inputFor(MAP, { kind: 'markdown' }))
    expect(md.filtered).toBe(true)
    expect(files(md.rows).every((r) => r.file.kind === 'markdown')).toBe(true)
    expect(md.matchedLinks).toBe(files(md.rows).length)
    expect(md.matchedLinks).toBeLessThan(all.matchedLinks)
    expect(md.rows.some((r) => r.kind === 'empty')).toBe(false)
    const h = view.hierarchyByMap.get(MAP)!
    for (const row of md.rows) {
      if (row.kind !== 'folder') continue
      const below = [row.conceptId, ...(h.childrenOf.get(row.conceptId) ?? [])]
      const subtreeHasMd = (id: string): boolean =>
        (view.filesByConcept.get(id) ?? []).some((f) => f.kind === 'markdown') ||
        (h.childrenOf.get(id) ?? []).some(subtreeHasMd)
      expect(below.some(subtreeHasMd)).toBe(true)
    }
    const none = flattenFolderRows(inputFor(MAP, { kind: 'image' }))
    expect(none.matchedLinks).toBe(files(none.rows).length)
    expect(files(none.rows).every((r) => r.file.kind === 'image')).toBe(true)
  })

  it('sorts files by name or modified date in both directions', () => {
    const inBfs = (sort: FlattenInput['sort']) =>
      files(flattenFolderRows(inputFor(MAP, { sort })).rows)
        .filter((r) => r.conceptId === 'c_bfs')
        .map((r) => r.file)
    const asc = inBfs({ key: 'name', dir: 'asc' }).map((f) => f.name)
    expect(asc).toEqual(
      [...asc].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })),
    )
    expect(inBfs({ key: 'name', dir: 'desc' }).map((f) => f.name)).toEqual([...asc].reverse())
    const newest = inBfs({ key: 'modified', dir: 'desc' }).map((f) => f.modified)
    expect(newest).toEqual([...newest].sort((a, b) => b - a))
  })

  it('adds a "No files yet" line under an empty leaf, never while filtering', () => {
    const id = store.getState().createConcept({ mapId: MAP, name: 'Heaps', x: 0, y: 0 })!
    const { rows } = flattenFolderRows(inputFor())
    const at = rows.findIndex((r) => r.kind === 'folder' && r.conceptId === id)
    expect(rows[at + 1]).toMatchObject({ kind: 'empty', conceptId: id, conceptName: 'Heaps' })
    expect(flattenFolderRows(inputFor(MAP, { kind: 'pdf' })).rows.some((r) => r.kind === 'empty')).toBe(false)
  })

  it('keeps the invariants in Demo mode (private files leave the tree and the totals together)', () => {
    store.getState().setPrefs({ demoMode: true })
    const view = selectView(store.getState())
    const stats = view.statsByMap.get(MAP)!
    const { rows } = flattenFolderRows(inputFor())
    expect(files(rows)).toHaveLength(stats.links)
    expect(new Set(files(rows).map((r) => r.path)).size).toBe(stats.files)
    expect(files(rows).every((r) => !r.file.private)).toBe(true)
  })

  it('gives the Lab every branch open, without the root row', () => {
    store.getState().setExpanded(expandKey(MAP, 'c_graph'), false)
    const view = selectView(store.getState())
    const lab = folderRowsForLab(view, MAP)
    const stats = view.statsByMap.get(MAP)!
    expect(lab.filter((r) => r.kind === 'folder')).toHaveLength(stats.concepts)
    expect(lab.filter((r) => r.kind === 'file')).toHaveLength(stats.links)
    expect(allExpandKeys(MAP, view.conceptsByMap.get(MAP)!)).toHaveLength(stats.concepts + 1)
  })
})
