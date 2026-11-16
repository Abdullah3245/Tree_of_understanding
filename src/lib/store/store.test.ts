import { beforeEach, describe, expect, it } from 'vitest'
import { TOAST } from '@/lib/copy'
import { DEFAULT_PREFERENCES, EMPTY_LOCAL } from '@/lib/model/types'
import { createAppStore, type AppState } from '@/lib/store'
import { selectView } from '@/lib/store/view'
import { T0, scanFiles, starter, wf } from '@/test/fixtures'

const BFS_NOTE = 'Algorithms/Notes/BFS_shortest_paths.pdf'
let store: ReturnType<typeof createAppStore>
const s = (): AppState => store.getState()
const view = () => selectView(s())

beforeEach(() => {
  store = createAppStore()
  s().hydrate({
    source: { id: 'sample', kind: 'sample', name: 'Sample workspace' },
    index: starter(),
    scan: { files: scanFiles(), scannedAt: T0, durationMs: 3, truncated: false },
    local: EMPTY_LOCAL,
    prefs: DEFAULT_PREFERENCES,
    connection: 'connected',
  })
})

describe('linking: one file, many concepts', () => {
  it('links BFS_shortest_paths.pdf to a third concept without touching the file list', () => {
    const before = s().scan.files
    expect(s().linkFile(BFS_NOTE, 'c_dijkstra', 'related to')).toBe(true)
    expect(s().index.files[BFS_NOTE]!.links.map((l) => l.conceptId)).toEqual([
      'c_bfs',
      'c_shortest',
      'c_dijkstra',
    ])
    expect(s().scan.files).toBe(before) // same array: nothing was added or copied
    expect(s().toasts.at(-1)).toMatchObject({
      message: 'Linked to Dijkstra · one file, 3 concepts',
      action: 'undo',
    })
    expect(
      view()
        .filesByConcept.get('c_dijkstra')!
        .map((f) => f.path),
    ).toEqual([BFS_NOTE])
    expect(view().fileByPath.get(BFS_NOTE)!.conceptIds).toHaveLength(3)
  })
  it('linking twice is a no-op with an info toast and no history entry', () => {
    const n = s().past.length
    expect(s().linkFile(BFS_NOTE, 'c_bfs')).toBe(false)
    expect(s().past.length).toBe(n)
    expect(s().toasts.at(-1)).toMatchObject({ kind: 'info', message: TOAST.alreadyLinked })
  })
  it('creates the record with the scan fingerprint for a first link, and removes it when empty again', () => {
    s().linkFile('Inbox/HW3_solutions.pdf', 'c_dijkstra', 'example of')
    expect(s().index.files['Inbox/HW3_solutions.pdf']).toMatchObject({
      size: 4000,
      modified: T0 - 9000,
      links: [{ conceptId: 'c_dijkstra', label: 'example of' }],
    })
    s().unlinkFile('Inbox/HW3_solutions.pdf', 'c_dijkstra')
    expect(s().index.files['Inbox/HW3_solutions.pdf']).toBeUndefined()
  })
  it('links several files as one history entry', () => {
    expect(
      s().linkFiles(
        ['Inbox/HW3_solutions.pdf', 'Algorithms/Lectures/Lecture 9 - Dijkstra.pdf', BFS_NOTE],
        'c_dijkstra',
      ),
    ).toBe(3)
    expect(s().past).toHaveLength(1)
    s().undo()
    expect(view().filesByConcept.get('c_dijkstra')).toBeUndefined()
  })
})

describe('undo / redo', () => {
  it('multi-step undo and redo restore exact documents', () => {
    const d0 = s().index
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    const d1 = s().index
    s().unlinkFile(BFS_NOTE, 'c_bfs')
    const cid = s().createConcept({ mapId: 'm_algorithms', name: 'A*', x: 10.4, y: 20.6 })
    expect(s().past.map((e) => e.label)).toEqual(['Link file', 'Unlink file', 'Create concept'])
    expect(s().index.concepts.find((c) => c.id === cid)).toMatchObject({ x: 10, y: 21 })
    s().undo()
    s().undo()
    expect(s().index.files).toEqual(d1.files)
    s().undo()
    expect(s().index.files).toEqual(d0.files)
    expect(s().undo()).toBe(false)
    s().redo()
    s().redo()
    s().redo()
    expect(s().index.concepts.some((c) => c.id === cid)).toBe(true)
    expect(s().redo()).toBe(false)
  })
  it('a new commit clears redo; history toast is unique and follows the stack', () => {
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    s().undo()
    expect(s().toasts.filter((t) => t.action)).toHaveLength(1)
    expect(s().toasts.at(-1)).toMatchObject({
      action: 'redo',
      message: TOAST.undone,
      historyId: s().future.at(-1)!.id,
    })
    s().toggleFileStar(BFS_NOTE)
    expect(s().future).toHaveLength(0)
  })
  it('no-op recipes add nothing', () => {
    const rev = s().rev
    s().moveConcept('c_bfs', 190, 260)
    s().setUnitCollapsed('u_none', true)
    s().unlinkFile(BFS_NOTE, 'c_graph')
    expect(s().past).toHaveLength(0)
    expect(s().rev).toBe(rev)
  })
  it('coalesces rapid moves of one node into one entry, silently', () => {
    const toasts = s().toasts.length
    s().moveConcept('c_bfs', 200, 260)
    s().moveConcept('c_bfs', 210, 265)
    s().moveConcept('c_bfs', 220, 270)
    expect(s().past).toHaveLength(1)
    expect(s().toasts.length).toBe(toasts)
    s().undo()
    expect(s().index.concepts.find((c) => c.id === 'c_bfs')).toMatchObject({ x: 190, y: 260 })
  })
  it('caps history at 100 entries', () => {
    for (let i = 0; i < 130; i++) s().createConcept({ mapId: 'm_algorithms', name: `n${i}`, x: i, y: i })
    expect(s().past).toHaveLength(100)
  })
  it('undo after an external rename keeps the links on the renamed file', () => {
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    const renamed = 'Algorithms/Notes/bfs-final.pdf'
    const moved = s().setScan({
      files: scanFiles().map((f) => (f.path === BFS_NOTE ? wf(renamed, f.size, f.modified) : f)),
      scannedAt: T0,
      durationMs: 2,
      truncated: false,
    })
    expect(moved).toEqual([{ from: BFS_NOTE, to: renamed }])
    expect(s().index.files[renamed]!.links).toHaveLength(3)
    expect(s().past).toHaveLength(1) // the rename itself is not a history entry
    s().undo() // snapshot still has the OLD path → settle() re-applies the rename
    expect(s().index.files[BFS_NOTE]).toBeUndefined()
    expect(s().index.files[renamed]!.links.map((l) => l.conceptId)).toEqual(['c_bfs', 'c_shortest'])
    s().redo()
    expect(s().index.files[renamed]!.links).toHaveLength(3)
  })
  it('an outside move is followed even when a look-alike copy was already listed; undo replays it exactly', () => {
    const dup = 'Algorithms/Notes/BFS_shortest_paths (1).pdf'
    const note = scanFiles().find((f) => f.path === BFS_NOTE)!
    const withDup = [...scanFiles(), wf(dup, note.size, note.modified + 161)]
    s().setScan({ files: withDup, scannedAt: T0 + 1, durationMs: 2, truncated: false })
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    const moved = 'Archive/week3.pdf'
    const renames = s().setScan({
      files: withDup.map((f) => (f.path === BFS_NOTE ? wf(moved, f.size, f.modified) : f)),
      scannedAt: T0 + 2,
      durationMs: 2,
      truncated: false,
    })
    expect(renames).toEqual([{ from: BFS_NOTE, to: moved }])
    expect(s().index.files[dup]).toBeUndefined()
    expect(s().index.files[moved]!.links).toHaveLength(3)
    expect(s().toasts.at(-1)!.message).toBe('Followed a renamed file: week3.pdf keeps its connections.')
    s().undo()
    expect(s().index.files[dup]).toBeUndefined()
    expect(s().index.files[moved]!.links.map((l) => l.conceptId)).toEqual(['c_bfs', 'c_shortest'])
  })
  it('a file that vanished next to an already-listed copy is offered for relinking, not followed', () => {
    const dup = 'Algorithms/Notes/BFS_shortest_paths copy.pdf'
    const note = scanFiles().find((f) => f.path === BFS_NOTE)!
    const withDup = [...scanFiles(), wf(dup, note.size, note.modified)]
    s().setScan({ files: withDup, scannedAt: T0 + 1, durationMs: 2, truncated: false })
    const toasts = s().toasts.length
    const renames = s().setScan({
      files: withDup.filter((f) => f.path !== BFS_NOTE),
      scannedAt: T0 + 2,
      durationMs: 2,
      truncated: false,
    })
    expect(renames).toEqual([])
    expect(s().toasts).toHaveLength(toasts)
    expect(s().ambiguous).toEqual({ [BFS_NOTE]: [dup] })
    expect(view().missing.map((f) => f.path)).toEqual([BFS_NOTE])
  })
})

describe('cascades and guards', () => {
  it('deleting a concept removes its edges and links, undo restores all', () => {
    const before = s().index
    s().deleteConcept('c_bfs')
    expect(s().index.edges.map((e) => e.id)).toEqual(['e_3'])
    expect(s().index.files[BFS_NOTE]!.links.map((l) => l.conceptId)).toEqual(['c_shortest'])
    expect(s().index.files['Algorithms/Notes/Private diary.md']!.links).toEqual([]) // kept: still private + note
    s().undo()
    expect(s().index.edges).toEqual(before.edges)
    expect(s().index.files).toEqual(before.files)
  })
  it('deleting a map removes its concepts, edges and links', () => {
    s().deleteMap('m_algorithms')
    expect(s().index.concepts.map((c) => c.id)).toEqual(['c_cell'])
    expect(s().index.edges).toEqual([])
    expect(Object.keys(s().index.files)).toEqual(['Algorithms/Notes/Private diary.md'])
  })
  it('rejects duplicate, reversed-duplicate, self and cross-map edges', () => {
    expect(s().createEdge({ from: 'c_graph', to: 'c_bfs' })).toBeNull()
    expect(s().createEdge({ from: 'c_bfs', to: 'c_graph' })).toBeNull()
    expect(s().createEdge({ from: 'c_bfs', to: 'c_bfs' })).toBeNull()
    expect(s().createEdge({ from: 'c_bfs', to: 'c_cell' })).toBeNull()
    expect(s().createEdge({ from: 'c_graph', to: 'c_dijkstra', label: '  uses  ' })).toMatch(/^e_/)
    expect(s().index.edges.at(-1)).toMatchObject({ label: 'uses', mapId: 'm_algorithms' })
  })
  it('units: collapse all but one', () => {
    const u1 = s().createUnit({ mapId: 'm_algorithms', name: 'Unit 1', conceptIds: ['c_bfs'] })!
    const u2 = s().createUnit({ mapId: 'm_algorithms', name: 'Unit 2' })!
    s().setAllUnitsCollapsed('m_algorithms', true, u1)
    expect(s().index.units.map((u) => [u.id, u.collapsed])).toEqual([
      [u1, false],
      [u2, true],
    ])
    s().deleteUnit(u1)
    expect(s().index.concepts.find((c) => c.id === 'c_bfs')!.unitId).toBeUndefined()
  })
})

describe('derived view and Demo mode', () => {
  it('counts match between map stats and folder rows', () => {
    const v = view()
    expect(v.statsByMap.get('m_algorithms')).toEqual({ concepts: 4, edges: 3, files: 2, links: 3 })
    expect(v.fileCountByConcept.get('c_bfs')).toBe(2)
    expect(v.unlinked.map((f) => f.path)).toEqual([
      'Algorithms/Lectures/Lecture 9 - Dijkstra.pdf',
      'Inbox/HW3_solutions.pdf',
    ])
    expect([...v.hierarchyByMap.get('m_algorithms')!.parentOf]).toEqual([
      ['c_graph', null],
      ['c_bfs', 'c_graph'],
      ['c_shortest', 'c_bfs'],
      ['c_dijkstra', 'c_shortest'],
    ])
    const rows = [...v.conceptsByMap.get('m_algorithms')!].reduce(
      (n, c) => n + (v.filesByConcept.get(c.id)?.length ?? 0),
      0,
    )
    expect(rows).toBe(v.statsByMap.get('m_algorithms')!.links)
  })
  it('Demo mode removes private files from every collection in one state change', () => {
    let renders = 0
    const unsub = store.subscribe(
      (st) => selectView(st),
      () => {
        renders++
      },
    )
    s().setDemoMode(true)
    unsub()
    expect(renders).toBe(1)
    const v = view()
    const everywhere = [
      ...v.files,
      ...v.unlinked,
      ...v.starred,
      ...v.missing,
      ...[...v.filesByConcept.values()].flat(),
    ].map((f) => f.path)
    expect(everywhere).not.toContain('Algorithms/Notes/Private diary.md')
    expect(v.fileByPath.has('Algorithms/Notes/Private diary.md')).toBe(false)
    expect(v.hiddenCount).toBe(1)
    expect(v.displayName).toBe('Demo Student')
    expect(v.fileCountByConcept.get('c_bfs')).toBe(1)
    expect(v.statsByMap.get('m_algorithms')).toMatchObject({ files: 1, links: 2 })
  })
  it('note files are blurred, not hidden', () => {
    s().setFilePrivate('Algorithms/Notes/Private diary.md', false)
    s().setDemoMode(true)
    expect(view().fileByPath.get('Algorithms/Notes/Private diary.md')).toMatchObject({
      note: true,
      blurPreview: true,
      private: false,
    })
  })
  it('selectView is referentially stable; unrelated entries keep identity', () => {
    const v1 = view()
    expect(view()).toBe(v1)
    s().pushToast({ kind: 'info', message: 'x' })
    expect(view()).toBe(v1)
    const other = v1.fileByPath.get('Inbox/HW3_solutions.pdf')
    s().toggleFileStar(BFS_NOTE)
    const v2 = view()
    expect(v2).not.toBe(v1)
    expect(v2.fileByPath.get('Inbox/HW3_solutions.pdf')).toBe(other)
    expect(v2.fileByPath.get(BFS_NOTE)).not.toBe(v1.fileByPath.get(BFS_NOTE))
    expect(v2.starred.map((f) => f.path)).toEqual([BFS_NOTE])
  })
  it('a record without a file shows up as missing', () => {
    s().setScan({
      files: scanFiles().filter((f) => f.path !== BFS_NOTE),
      scannedAt: T0,
      durationMs: 1,
      truncated: false,
    })
    expect(view().missing.map((f) => f.path)).toEqual([BFS_NOTE])
    expect(view().fileByPath.get(BFS_NOTE)).toMatchObject({ missing: true, kind: 'pdf', size: 10575 })
  })
  it('recent list keeps 30 unique paths, newest first', () => {
    for (let i = 0; i < 40; i++) s().recordOpened(`f${i % 35}.pdf`)
    expect(s().local.recent).toHaveLength(30)
    expect(s().local.recent[0]!.path).toBe('f4.pdf')
  })
  it('500 files / 150 concepts: buildView < 15 ms', () => {
    const index = starter()
    index.files = {}
    for (let i = 0; i < 150; i++)
      index.concepts.push({ id: `c_${i}`, mapId: 'm_bio', name: `C${i}`, description: '', x: i, y: i })
    const files = Array.from({ length: 500 }, (_, i) => wf(`U${i % 6}/file-${i}.pdf`, 1000 + i, T0 + i))
    for (const [i, f] of files.entries())
      index.files[f.path] = {
        size: f.size,
        modified: f.modified,
        links: [
          { conceptId: `c_${i % 150}`, label: 'related to', createdAt: 'x' },
          { conceptId: `c_${(i * 7) % 150}`, label: 'part of', createdAt: 'x' },
        ].filter((l, k, a) => a.findIndex((x) => x.conceptId === l.conceptId) === k),
      }
    s().hydrate({
      source: { id: 'scale', kind: 'sample', name: 'Scale' },
      index,
      scan: { files, scannedAt: T0, durationMs: 1, truncated: false },
      local: EMPTY_LOCAL,
      prefs: DEFAULT_PREFERENCES,
      connection: 'connected',
    })
    const t = performance.now()
    const v = view()
    const ms = performance.now() - t
    expect(v.files).toHaveLength(500)
    console.log(`buildView 500 files / 155 concepts: ${ms.toFixed(2)} ms`)
    expect(ms).toBeLessThan(15)
  })
})

describe('read-only tab', () => {
  it('blocks every document change and explains why', () => {
    s().setReadOnly(true)
    const before = s().index
    expect(s().linkFile(BFS_NOTE, 'c_dijkstra')).toBe(false)
    s().moveConcept('c_bfs', 1, 2)
    expect(s().index).toBe(before)
    expect(s().past).toHaveLength(0)
    expect(s().toasts.at(-1)?.message).toMatch(/open in another tab/)
  })
})
