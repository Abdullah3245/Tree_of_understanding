// The data half of the Jimmy flow and R4/R8 evidence, run against the real pieces: the course documents' real bytes in an
// in-memory folder, the real IndexedDB cache (fake-indexeddb), the real store, controller and integrity snapshot.
// Order = PLAN D23: link → disk identical → rename outside the app → rename followed → ⌘Z (2 links on the new name)
// → ⇧⌘Z (3) → reload → 3 links and no Reconnect banner.
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { compareIntegrity, copiesOf, snapshotIntegrity } from '@/lib/fs/integrity'
import { FsError, type FileSystemProvider } from '@/lib/fs/provider'
import { buildSampleBytes, createSampleProvider } from '@/lib/fs/sampleProvider'
import { comparePaths, splitPath, toWorkspaceFile } from '@/lib/model/paths'
import { TOU_FILENAME, type FilePath } from '@/lib/model/types'
import { parseTou } from '@/lib/model/validate'
import { cache, resetDbForTests, type WorkspaceRecord } from '@/lib/persist/db'
import { createWorkspaceController, type CacheApi, type WorkspaceController } from '@/lib/persist/workspace'
import { courseDataset } from '@/lib/sample/datasets/course'
import { scaleDataset } from '@/lib/sample/datasets/scale'
import { createAppStore } from '@/lib/store'

const PDF = 'Algorithms/Notes/BFS_shortest_paths.pdf'
const RENAMED = 'Algorithms/Notes/BFS and shortest paths.pdf'
const ANCHOR = Date.UTC(2026, 10, 15, 9)

/** A folder in memory holding the 83 course files' real bytes; rename keeps bytes and modified date, like Finder. */
function memoryFolder() {
  const files = new Map<FilePath, { bytes: Uint8Array; modified: number }>()
  courseDataset.docs.forEach((d, i) =>
    files.set(d.path, { bytes: buildSampleBytes(d), modified: ANCHOR - d.daysAgo * 86_400_000 - i * 60_000 }),
  )
  const disk = { files, tou: null as string | null, touModified: 0, clock: ANCHOR, scans: 0, prompts: 0 }
  const handle = {
    name: 'School',
    kind: 'directory',
    isSameEntry: async (o: unknown) => o === handle,
  } as unknown as FileSystemDirectoryHandle
  const stamp = () => (disk.tou === null ? null : { size: disk.tou.length, modified: disk.touModified })
  const provider: FileSystemProvider = {
    source: { id: 'folder', kind: 'folder', name: 'School' },
    capabilities: { writeIndex: true, watch: false },
    queryPermission: async () => 'granted',
    requestPermission: async () => {
      disk.prompts++
      return 'granted'
    },
    async scan(opts) {
      disk.scans++
      const list = [...files].map(([path, f]) => toWorkspaceFile(path, f.bytes.length, f.modified))
      list.sort((a, b) => comparePaths(a.path, b.path))
      opts?.onProgress?.(list.length)
      return { files: list, scannedAt: disk.clock, durationMs: 1, truncated: false }
    },
    async getFile(path) {
      const f = files.get(path)
      if (!f) throw new FsError('not-found', path)
      return new File([f.bytes as BlobPart], splitPath(path).name, { lastModified: f.modified })
    },
    async stat(path) {
      const f = files.get(path)
      return f ? toWorkspaceFile(path, f.bytes.length, f.modified) : null
    },
    readIndex: async () => (disk.tou === null ? null : { text: disk.tou, stamp: stamp()! }),
    statIndex: async () => stamp(),
    async writeIndex(text) {
      disk.tou = text
      disk.touModified = ++disk.clock
      return stamp()!
    },
    backupIndex: async (_text, tag) => `tree-of-understanding.${tag}.bak.tou`,
    importFile: async () => {
      throw new FsError('unsupported', 'not used here')
    },
    resolveHandle: async () => null,
    watch: () => () => undefined,
    dispose() {},
  }
  const rename = (from: FilePath, to: FilePath) => {
    files.set(to, files.get(from)!)
    files.delete(from)
  }
  return { disk, handle, provider, rename }
}

/** The real IndexedDB cache. Only the directory handle is swapped: Chrome stores it by structured clone, the fake cannot. */
const realCache: CacheApi = {
  ...cache,
  putWorkspace: (rec) => cache.putWorkspace({ ...rec, handle: undefined }),
  getWorkspace: async (id) => withHandle(await cache.getWorkspace(id)),
  loadBoot: async (id) => {
    const boot = await cache.loadBoot(id)
    return { ...boot, workspace: withHandle(boot.workspace) }
  },
}
function withHandle(rec: WorkspaceRecord | undefined): WorkspaceRecord | undefined {
  return rec?.id === 'folder' ? { ...rec, handle: folder.handle } : rec
}

let folder: ReturnType<typeof memoryFolder>
let store: ReturnType<typeof createAppStore>
let ws: WorkspaceController
let sampleScans = 0
const s = () => store.getState()
function startApp() {
  store = createAppStore()
  ws = createWorkspaceController({
    store,
    cache: realCache,
    datasets: { sample: courseDataset, scale: scaleDataset },
    folderSupported: () => true,
    pickFolder: async () => folder.handle,
    folderProvider: () => folder.provider,
    sampleProvider: (dataset, options) => {
      const p = createSampleProvider(dataset, { ...options, anchor: ANCHOR })
      return {
        ...p,
        scan: (o) => {
          sampleScans++
          return p.scan(o)
        },
      }
    },
  })
  return ws
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const linksOf = (path: FilePath) => s().index.files[path]?.links.map((l) => l.conceptId) ?? []

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory() // a fresh, empty browser profile per test
  resetDbForTests()
  folder = memoryFolder()
  sampleScans = 0
})

describe('Jimmy: one file, many concepts, no copies (R4, PLAN D23)', () => {
  it('link → identical disk → outside rename followed → undo / redo on the new name → reload keeps 3 links', async () => {
    await startApp().boot()
    expect(await ws.openFolder()).toBe('opened')
    expect(s().scan.files).toHaveLength(83)
    expect(linksOf(PDF)).toEqual(['c_bfs', 'c_shortest'])

    // 1. link BFS_shortest_paths.pdf to Dijkstra through the relationship popover's confirm path
    const before = await snapshotIntegrity(ws.provider())
    s().proposeLink([{ status: 'inside', path: PDF }], 'c_dijkstra', null)
    expect(await ws.confirmLink('related to')).toBe(1)
    expect(linksOf(PDF)).toEqual(['c_bfs', 'c_shortest', 'c_dijkstra'])
    expect(s().toasts.at(-1)).toMatchObject({
      message: 'Linked to Dijkstra · one file, 3 concepts',
      action: 'undo',
    })
    await ws.flush()

    // 2. the disk is identical: same count, same bytes, one copy; only the .tou changed (scans never list it)
    const after = await snapshotIntegrity(ws.provider())
    expect(after.fileCount).toBe(83)
    expect(after.fileCount).toBe(before.fileCount)
    expect(compareIntegrity(before, after)).toEqual({ identical: true, added: [], removed: [], changed: [] })
    expect(after.digest).toBe(before.digest)
    expect(copiesOf(after, PDF)).toEqual([PDF])
    expect(after.hashes[TOU_FILENAME]).toBeUndefined()
    const onDisk = parseTou(folder.disk.tou!)
    expect(onDisk.ok && onDisk.index.files[PDF]!.links).toHaveLength(3)

    // 3. renamed outside the app (same bytes, same modified date) → 4. followed on the next foreground
    folder.rename(PDF, RENAMED)
    await ws.onForeground()
    expect(s().index.files[PDF]).toBeUndefined()
    expect(linksOf(RENAMED)).toEqual(['c_bfs', 'c_shortest', 'c_dijkstra'])
    expect(s().toasts.some((t) => t.message.startsWith('Followed a renamed file'))).toBe(true)

    // 5. ⌘Z undoes the link and keeps the new name; 6. ⇧⌘Z brings it back
    expect(s().undo()).toBe(true)
    expect(s().index.files[PDF]).toBeUndefined()
    expect(linksOf(RENAMED)).toEqual(['c_bfs', 'c_shortest'])
    expect(s().redo()).toBe(true)
    expect(linksOf(RENAMED)).toEqual(['c_bfs', 'c_shortest', 'c_dijkstra'])
    await ws.flush()
    const written = parseTou(folder.disk.tou!)
    expect(written.ok && Object.keys(written.index.files)).toContain(RENAMED)
    expect(written.ok && Object.keys(written.index.files)).not.toContain(PDF)

    // 7. reload: hydrated from IndexedDB with no disk access, connected (no Reconnect banner), still 3 links
    ws.dispose()
    const scans = folder.disk.scans
    await startApp().boot()
    expect(folder.disk.scans).toBe(scans)
    expect(s()).toMatchObject({
      booted: true,
      connection: 'connected',
      source: { id: 'folder', name: 'School' },
    })
    expect(linksOf(RENAMED)).toHaveLength(3)
    await settle() // the post-paint sync: rescan + .tou check
    await settle()
    expect(folder.disk.scans).toBe(scans + 1)
    expect(s().connection).toBe('connected')
    expect(folder.disk.prompts).toBe(0)
    expect(linksOf(RENAMED)).toEqual(['c_bfs', 'c_shortest', 'c_dijkstra'])
    expect(s().index.files[PDF]).toBeUndefined()
    ws.dispose()
  })
})

describe('startWorkspace path: the sample workspace boots fast (R8)', () => {
  it('first visit builds the 83 sample files once; a reload hydrates from IndexedDB without building anything', async () => {
    let t = performance.now()
    await startApp().boot()
    const first = performance.now() - t
    expect(s()).toMatchObject({ booted: true, source: { id: 'sample', name: 'Sample workspace' } })
    expect(s().scan.files).toHaveLength(83)
    expect(Object.keys(s().index.files)).toHaveLength(73)
    expect(s().local.recent).toHaveLength(3)
    expect(sampleScans).toBe(1)
    expect(first).toBeLessThan(2000) // Chrome: ≈ 45 ms; jsdom + fake-indexeddb are far slower
    ws.dispose()

    t = performance.now()
    await startApp().boot()
    const reopen = performance.now() - t
    expect(sampleScans).toBe(1) // nothing rebuilt, nothing listed before first paint
    expect(s().scan.files).toHaveLength(83)
    expect(s().scan.fromCache).toBe(true)
    expect(reopen).toBeLessThan(1000) // R8 budget; Chrome: ≈ 1.5 ms
    ws.dispose()
  })
  it('the scale workspace (583 files) opens and reopens within budget', async () => {
    await startApp().boot()
    let t = performance.now()
    await ws.openSample('scale')
    const first = performance.now() - t
    expect(s().scan.files).toHaveLength(583)
    expect(s().index.maps.map((m) => m.id)).toEqual([
      'm_algorithms',
      'm_biology',
      'm_hci',
      'm_scale',
      'm_fifty',
    ])
    expect(first).toBeLessThan(5000) // Chrome: ≈ 220 ms
    ws.dispose()
    const scans = sampleScans
    t = performance.now()
    await startApp().boot()
    expect(performance.now() - t).toBeLessThan(1000)
    expect(sampleScans).toBe(scans)
    expect(s().source.id).toBe('scale')
    ws.dispose()
  })
  it('edits, undo and the toast survive a reload of the sample workspace', async () => {
    await startApp().boot()
    s().linkFile(PDF, 'c_dijkstra')
    expect(s().toasts.at(-1)).toMatchObject({ action: 'undo', historyId: s().past.at(-1)!.id })
    s().linkFile('Downloads/Lecture 7.pdf', 'c_bfs')
    s().undo()
    expect(s().toasts.at(-1)).toMatchObject({ kind: 'info', action: 'redo' })
    await ws.flush()
    ws.dispose()
    await startApp().boot()
    expect(linksOf(PDF)).toEqual(['c_bfs', 'c_shortest', 'c_dijkstra'])
    expect(linksOf('Downloads/Lecture 7.pdf')).toEqual([])
    expect(s().past).toHaveLength(0) // history is per session
    ws.dispose()
  })
})
