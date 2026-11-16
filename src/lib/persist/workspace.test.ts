import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FsError, type FileSystemProvider } from '@/lib/fs/provider'
import type { SampleDataset } from '@/lib/fs/sampleProvider'
import { toWorkspaceFile } from '@/lib/model/paths'
import { parseTou, serializeIndex } from '@/lib/model/validate'
import type {
  ScanResult,
  TouIndex,
  WorkspaceFile,
  WorkspaceId,
  WorkspaceLocal,
  Preferences,
} from '@/lib/model/types'
import type { BootData, IndexRecord, LocalRecord, ScanRecord, WorkspaceRecord } from '@/lib/persist/db'
import {
  backupTag,
  createWorkspaceController,
  type CacheApi,
  type WorkspaceController,
} from '@/lib/persist/workspace'
import { createAppStore } from '@/lib/store'
import { T0, scanFiles, starter } from '@/test/fixtures'

const BFS_NOTE = 'Algorithms/Notes/BFS_shortest_paths.pdf'

/* ── in-memory cache (IndexedDB stand-in) ──────────────────────────────── */
function memoryCache() {
  const db = {
    prefs: undefined as Preferences | undefined,
    active: undefined as WorkspaceId | undefined,
    workspaces: new Map<WorkspaceId, WorkspaceRecord>(),
    indexes: new Map<WorkspaceId, IndexRecord>(),
    scans: new Map<WorkspaceId, ScanRecord>(),
    locals: new Map<WorkspaceId, LocalRecord>(),
    moved: [] as string[],
    blobs: [] as Array<{ path: string; blob: Blob; modified: number }>,
  }
  const api: CacheApi = {
    async loadBoot(forId) {
      const id = forId ?? db.active ?? 'sample'
      return {
        prefs: db.prefs,
        active: db.active,
        workspace: db.workspaces.get(id),
        index: db.indexes.get(id),
        scan: db.scans.get(id),
        local: db.locals.get(id),
      } satisfies BootData
    },
    async putPrefs(p) {
      db.prefs = p
    },
    async setActive(id) {
      db.active = id
    },
    async getWorkspace(id) {
      return db.workspaces.get(id)
    },
    async putWorkspace(rec) {
      db.workspaces.set(rec.id, { ...rec, touStamp: rec.touStamp ? { ...rec.touStamp } : null })
    },
    async getIndex(id) {
      return db.indexes.get(id)
    },
    async putIndex(id, index, dirty) {
      db.indexes.set(id, { id, index, dirty, savedAt: Date.now() })
    },
    async getScan(id) {
      return db.scans.get(id)
    },
    async putScan(id, scan) {
      db.scans.set(id, { id, ...scan })
    },
    async getLocal(id) {
      return db.locals.get(id)
    },
    async putLocal(id, local: WorkspaceLocal) {
      db.locals.set(id, { id, ...local })
    },
    async moveText(_ws, from, to) {
      db.moved.push(`${from}→${to}`)
    },
    async clearWorkspace(ws) {
      db.workspaces.delete(ws)
      db.indexes.delete(ws)
      db.scans.delete(ws)
      db.locals.delete(ws)
    },
    importStore: () => ({
      list: async () => db.blobs,
      put: async (r) => {
        db.blobs.push(r)
      },
    }),
  }
  return { db, api }
}

/* ── a fake folder on a fake disk ──────────────────────────────────────── */
function fakeFolder(files: WorkspaceFile[] = scanFiles()) {
  const disk = {
    files: new Map(files.map((f) => [f.path, f])),
    tou: null as string | null,
    touModified: 0,
    backups: [] as string[],
    permission: 'granted' as PermissionState,
    answer: null as PermissionState | null, // what the student clicks in Chrome's prompt ("Allow" = 'granted')
    requests: 0, // requestPermission calls = prompts shown
    failScan: null as string | null,
    failWrite: null as string | null,
    writes: 0,
    scans: 0,
    clock: T0,
  }
  const stamp = () => (disk.tou === null ? null : { size: disk.tou.length, modified: disk.touModified })
  const check = () => {
    if (disk.permission !== 'granted') throw new DOMException('no access', 'NotAllowedError')
  }
  const handle = {
    name: 'School',
    kind: 'directory',
    isSameEntry: async (o: unknown) => o === handle,
  } as unknown as FileSystemDirectoryHandle
  const provider: FileSystemProvider = {
    source: { id: 'folder', kind: 'folder', name: 'School' },
    capabilities: { writeIndex: true, watch: false },
    queryPermission: async () => disk.permission,
    async requestPermission() {
      disk.requests++
      if (disk.permission === 'prompt' && disk.answer) disk.permission = disk.answer
      return disk.permission
    },
    async scan(opts): Promise<ScanResult> {
      check()
      if (disk.failScan) throw new DOMException('gone', disk.failScan)
      disk.scans++
      opts?.onProgress?.(disk.files.size)
      return {
        files: [...disk.files.values()].sort((a, b) => (a.path < b.path ? -1 : 1)),
        scannedAt: disk.clock,
        durationMs: 1,
        truncated: false,
      }
    },
    async getFile(path) {
      check()
      const f = disk.files.get(path)
      if (!f) throw new FsError('not-found', path)
      return new File(['x'.repeat(8)], f.name, { lastModified: f.modified })
    },
    async stat(path) {
      return disk.files.get(path) ?? null
    },
    async readIndex() {
      check()
      return disk.tou === null ? null : { text: disk.tou, stamp: stamp()! }
    },
    async statIndex() {
      check()
      return stamp()
    },
    async writeIndex(text) {
      check()
      if (disk.failWrite) throw new DOMException('nope', disk.failWrite)
      disk.writes++
      disk.tou = text
      disk.touModified = ++disk.clock
      return stamp()!
    },
    async backupIndex(text, tag) {
      disk.backups.push(text)
      return `tree-of-understanding.${tag}.bak.tou`
    },
    async importFile(file, dir = 'Inbox') {
      const f = toWorkspaceFile(`${dir}/${file.name}`, file.size, file.lastModified)
      disk.files.set(f.path, f)
      return f
    },
    resolveHandle: async () => null,
    watch: () => () => undefined,
    dispose() {},
  }
  const externalEdit = (mutate: (i: TouIndex) => void) => {
    const r = parseTou(disk.tou!)
    if (!r.ok) throw new Error('bad')
    mutate(r.index)
    disk.tou = serializeIndex(r.index)
    disk.touModified = ++disk.clock
  }
  return { disk, provider, handle, externalEdit }
}

const dataset = (id: 'sample' | 'scale'): SampleDataset => ({
  id,
  name: id === 'sample' ? 'Sample workspace' : 'Scale test',
  docs: [],
  buildIndex(files, workspaceName) {
    const index = starter()
    index.workspaceName = workspaceName ?? 'Sample workspace'
    const have = new Set(files.map((f) => f.path))
    for (const p of Object.keys(index.files)) if (!have.has(p)) delete index.files[p]
    return index
  },
})
const sampleProviderFake = (): FileSystemProvider => ({
  source: { id: 'sample', kind: 'sample', name: 'Sample workspace' },
  capabilities: { writeIndex: false, watch: false },
  queryPermission: async () => 'granted',
  requestPermission: async () => 'granted',
  scan: async () => ({ files: scanFiles(), scannedAt: T0, durationMs: 1, truncated: false }),
  getFile: async (p) => new File(['sample'], p.split('/').pop()!),
  stat: async () => null,
  readIndex: async () => null,
  statIndex: async () => null,
  writeIndex: async () => {
    throw new FsError('unsupported', 'x')
  },
  backupIndex: async () => {
    throw new FsError('unsupported', 'x')
  },
  importFile: async (file, dir = 'Inbox') =>
    toWorkspaceFile(`${dir}/${file.name}`, file.size, file.lastModified),
  resolveHandle: async () => null,
  watch: () => () => undefined,
  dispose() {},
})

let store: ReturnType<typeof createAppStore>
let mem: ReturnType<typeof memoryCache>
let folder: ReturnType<typeof fakeFolder>
let ws: WorkspaceController
const s = () => store.getState()
const make = () =>
  createWorkspaceController({
    store,
    cache: mem.api,
    datasets: { sample: dataset('sample'), scale: dataset('scale') },
    folderSupported: () => true,
    pickFolder: async () => folder.handle,
    folderProvider: () => folder.provider,
    sampleProvider: sampleProviderFake,
  })
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms)
/** Closes the app (all tabs) and starts it again with the same IndexedDB and the same disk. */
async function reopenApp() {
  ws.dispose()
  store = createAppStore()
  ws = make()
  await ws.boot()
}

beforeEach(() => {
  vi.useFakeTimers()
  store = createAppStore()
  mem = memoryCache()
  folder = fakeFolder()
  ws = make()
})
afterEach(() => {
  ws.dispose()
  vi.useRealTimers()
})

describe('boot and the sample workspace', () => {
  it('first run mounts the sample workspace and caches it', async () => {
    await ws.boot()
    expect(s()).toMatchObject({
      booted: true,
      connection: 'connected',
      source: { id: 'sample', kind: 'sample' },
    })
    expect(s().scan.files).toHaveLength(4)
    expect(Object.keys(s().index.files)).toHaveLength(2)
    expect(mem.db.active).toBe('sample')
    expect(mem.db.indexes.get('sample')).toMatchObject({ dirty: false })
  })
  it('sample edits reach the cache in the same task (no debounce) and never touch a disk', async () => {
    await ws.boot()
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    expect(s().save.state).toBe('pending')
    expect(mem.db.indexes.get('sample')!.index.files[BFS_NOTE]!.links).toHaveLength(2)
    await Promise.resolve() // one microtask: the click's task has not ended yet
    expect(mem.db.indexes.get('sample')!.index.files[BFS_NOTE]!.links).toHaveLength(3)
    await tick(0)
    expect(s().save.state).toBe('saved')
    s().setDemoMode(true)
    await tick(0)
    expect(mem.db.prefs?.demoMode).toBe(true)
  })
  it('commits made in one task are cached once', async () => {
    await ws.boot()
    const put = vi.spyOn(mem.api, 'putIndex')
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    s().linkFile(BFS_NOTE, 'c_graph')
    await Promise.resolve()
    expect(put).toHaveBeenCalledTimes(1)
    expect(mem.db.indexes.get('sample')!.index.files[BFS_NOTE]!.links).toHaveLength(4)
  })
})

describe('opening a folder and autosave', () => {
  beforeEach(async () => {
    await ws.boot()
  })
  it('opening a real folder drops the sample persona’s name, but never a name the student chose', async () => {
    expect(s().prefs.studentName).toBe('Jimmy Chen')
    await ws.openFolder()
    expect(s().prefs.studentName).toBe('')
    await tick(0)
    expect(mem.db.prefs?.studentName).toBe('')
    await ws.openSample('sample')
    s().setPrefs({ studentName: 'Ana Ruiz' })
    await ws.openFolder()
    expect(s().prefs.studentName).toBe('Ana Ruiz')
  })
  it('creates the .tou on first open: starter maps, links only for files that exist', async () => {
    folder.disk.files.delete('Algorithms/Notes/Private diary.md')
    expect(await ws.openFolder()).toBe('opened')
    expect(s()).toMatchObject({
      source: { id: 'folder', name: 'School' },
      connection: 'connected',
      save: { state: 'saved' },
    })
    const onDisk = parseTou(folder.disk.tou!)
    expect(onDisk.ok && onDisk.index.workspaceName).toBe('School')
    expect(onDisk.ok && Object.keys(onDisk.index.files)).toEqual([BFS_NOTE])
    expect(mem.db.active).toBe('folder')
    expect(mem.db.workspaces.get('folder')!.touStamp).toEqual({
      size: folder.disk.tou!.length,
      modified: folder.disk.touModified,
    })
  })
  it('debounces: five quick edits → one write 800 ms after the last one', async () => {
    await ws.openFolder()
    const base = folder.disk.writes
    for (let i = 0; i < 5; i++) {
      s().createConcept({ mapId: 'm_algorithms', name: `n${i}`, x: i, y: i })
      await tick(100)
    }
    await tick(699)
    expect(folder.disk.writes).toBe(base)
    await tick(1)
    expect(folder.disk.writes).toBe(base + 1)
    expect(s().save.state).toBe('saved')
    expect(parseTou(folder.disk.tou!)).toMatchObject({ ok: true })
    expect(mem.db.indexes.get('folder')).toMatchObject({ dirty: false })
  })
  it('max wait: continuous editing still writes within 5 s', async () => {
    await ws.openFolder()
    const base = folder.disk.writes
    for (let i = 0; i < 12; i++) {
      s().createConcept({ mapId: 'm_algorithms', name: `n${i}`, x: i, y: i })
      await tick(500)
    }
    expect(folder.disk.writes).toBeGreaterThanOrEqual(base + 1)
  })
  it('undo is persisted too', async () => {
    await ws.openFolder()
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    await tick(800)
    s().undo()
    await tick(800)
    const r = parseTou(folder.disk.tou!)
    expect(r.ok && r.index.files[BFS_NOTE]!.links.map((l) => l.conceptId)).toEqual(['c_bfs', 'c_shortest'])
  })
  it('an unreadable index is backed up, never silently overwritten', async () => {
    folder.disk.tou = '{ broken'
    folder.disk.touModified = 5
    await ws.openFolder()
    expect(folder.disk.backups).toEqual(['{ broken'])
    expect(parseTou(folder.disk.tou!)).toMatchObject({ ok: true })
    expect(s().toasts.some((t) => t.kind === 'error')).toBe(true)
  })
})

describe('external modification of the .tou', () => {
  beforeEach(async () => {
    await ws.boot()
    await ws.openFolder()
  })
  it('no local edits → the disk version is adopted, nothing is written', async () => {
    const writes = folder.disk.writes
    folder.externalEdit((i) => {
      i.maps[0]!.name = 'Algorithms II'
    })
    await ws.onForeground()
    expect(s().index.maps[0]!.name).toBe('Algorithms II')
    expect(s().past).toHaveLength(0)
    expect(folder.disk.writes).toBe(writes)
    expect(s().save.state).toBe('saved')
    await tick(2000)
    expect(folder.disk.writes).toBe(writes)
  })
  it('local edits + disk edits → conflict; "mine" backs up the disk version and writes ours', async () => {
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    folder.externalEdit((i) => {
      i.maps[0]!.name = 'Changed elsewhere'
    })
    const theirs = folder.disk.tou
    await tick(800)
    expect(s().externalChange).not.toBeNull()
    expect(s().save.state).toBe('local-only')
    expect(folder.disk.tou).toBe(theirs)
    expect(mem.db.indexes.get('folder')).toMatchObject({ dirty: true })
    await ws.resolveExternalChange('mine')
    expect(folder.disk.backups).toEqual([theirs])
    const r = parseTou(folder.disk.tou!)
    expect(r.ok && r.index.files[BFS_NOTE]!.links).toHaveLength(3)
    expect(r.ok && r.index.maps[0]!.name).toBe('Algorithms')
    expect(s()).toMatchObject({ externalChange: null, save: { state: 'saved' } })
  })
  it('"disk" keeps our version as a backup and loads theirs', async () => {
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    folder.externalEdit((i) => {
      i.maps[0]!.name = 'Changed elsewhere'
    })
    await tick(800)
    await ws.resolveExternalChange('disk')
    expect(s().index.maps[0]!.name).toBe('Changed elsewhere')
    expect(s().index.files[BFS_NOTE]!.links).toHaveLength(2)
    expect(parseTou(folder.disk.backups[0]!)).toMatchObject({ ok: true })
    expect(s().save.state).toBe('saved')
  })
  it('a choice that fails (backup refused) keeps the dialog up, so nothing is decided silently', async () => {
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    folder.externalEdit((i) => {
      i.maps[0]!.name = 'Changed elsewhere'
    })
    await tick(800)
    const theirs = folder.disk.tou
    const backup = folder.provider.backupIndex
    folder.provider.backupIndex = async () => {
      throw new DOMException('busy', 'NoModificationAllowedError')
    }
    await expect(ws.resolveExternalChange('mine')).rejects.toBeDefined()
    expect(s().externalChange).not.toBeNull()
    expect(folder.disk.tou).toBe(theirs)
    folder.provider.backupIndex = backup
    await ws.resolveExternalChange('mine')
    expect(s().externalChange).toBeNull()
    const r = parseTou(folder.disk.tou!)
    expect(r.ok && r.index.files[BFS_NOTE]!.links).toHaveLength(3)
  })
  it('a deleted index file is written again', async () => {
    folder.disk.tou = null
    await ws.onForeground()
    expect(parseTou(folder.disk.tou!)).toMatchObject({ ok: true })
  })
})

describe('failures', () => {
  beforeEach(async () => {
    await ws.boot()
    await ws.openFolder()
  })
  it('a locked file is retried after 1 s, 3 s, 10 s, then reported; the cache keeps the change', async () => {
    folder.disk.failWrite = 'NoModificationAllowedError'
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    await tick(800)
    expect(s().save.state).toBe('pending')
    await tick(1000 + 3000 + 10_000)
    expect(s().save).toMatchObject({ state: 'error' })
    expect(mem.db.indexes.get('folder')).toMatchObject({ dirty: true })
    expect(mem.db.indexes.get('folder')!.index.files[BFS_NOTE]!.links).toHaveLength(3)
    folder.disk.failWrite = null
    await ws.flush()
    expect(s().save.state).toBe('saved')
  })
  it('permission lost while writing → reconnect state, then one click flushes', async () => {
    folder.disk.permission = 'prompt'
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    await tick(800)
    expect(s()).toMatchObject({ connection: 'needs-permission', save: { state: 'local-only' } })
    const writes = folder.disk.writes
    folder.disk.permission = 'granted'
    expect(await ws.reconnect()).toBe('connected')
    expect(folder.disk.writes).toBe(writes + 1)
    expect(s().save.state).toBe('saved')
  })
  it('"Don’t allow" → denied', async () => {
    folder.disk.permission = 'denied'
    expect(await ws.reconnect()).toBe('denied')
  })
})

describe('reload', () => {
  it('permission still granted → hydrated from cache first, synced with disk after paint; an outside rename is followed', async () => {
    await ws.boot()
    await ws.openFolder()
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    await tick(800)
    ws.dispose()
    // the app is closed; the file is renamed in Finder
    const old = folder.disk.files.get(BFS_NOTE)!
    folder.disk.files.delete(BFS_NOTE)
    folder.disk.files.set(
      'Algorithms/Notes/BFS final.pdf',
      toWorkspaceFile('Algorithms/Notes/BFS final.pdf', old.size, old.modified),
    )
    store = createAppStore()
    ws = make()
    const scans = folder.disk.scans
    await ws.boot()
    expect(folder.disk.scans).toBe(scans) // no disk access before first paint
    expect(s()).toMatchObject({ booted: true, connection: 'connected', source: { id: 'folder' } })
    expect(s().index.files[BFS_NOTE]!.links).toHaveLength(3) // cached state
    await tick(0)
    expect(s().index.files[BFS_NOTE]).toBeUndefined()
    expect(s().index.files['Algorithms/Notes/BFS final.pdf']!.links).toHaveLength(3)
    expect(mem.db.moved).toEqual([`${BFS_NOTE}→Algorithms/Notes/BFS final.pdf`])
    await tick(800)
    const r = parseTou(folder.disk.tou!)
    expect(r.ok && Object.keys(r.index.files)).toContain('Algorithms/Notes/BFS final.pdf')
  })
  it('all tabs were closed → needs one click; edits made meanwhile are flushed on reconnect', async () => {
    await ws.boot()
    await ws.openFolder()
    ws.dispose()
    folder.disk.permission = 'prompt'
    store = createAppStore()
    ws = make()
    await ws.boot()
    expect(s()).toMatchObject({ connection: 'needs-permission' })
    expect(s().scan.files).toHaveLength(4)
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    await tick(900)
    expect(s().save.state).toBe('local-only')
    expect(mem.db.indexes.get('folder')).toMatchObject({ dirty: true })
    const writes = folder.disk.writes
    folder.disk.permission = 'granted'
    await ws.reconnect()
    expect(folder.disk.writes).toBe(writes + 1)
    expect(mem.db.indexes.get('folder')).toMatchObject({ dirty: false })
  })
  it('a link made straight before a reload survives: pagehide queues the cache write before it returns', async () => {
    await ws.boot()
    await ws.openFolder()
    await tick(900)
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    void ws.flush().catch(() => undefined) // the pagehide handler: nothing after this line runs in the old page
    expect(mem.db.indexes.get('folder')).toMatchObject({ dirty: true })
    expect(mem.db.indexes.get('folder')!.index.files[BFS_NOTE]!.links).toHaveLength(3)
    ws.dispose()
    store = createAppStore()
    ws = make()
    await ws.boot()
    expect(s().index.files[BFS_NOTE]!.links).toHaveLength(3)
    await tick(0)
    const r = parseTou(folder.disk.tou!)
    expect(r.ok && r.index.files[BFS_NOTE]!.links).toHaveLength(3)
  })
  it('a .tou broken outside the app is kept once and rewritten from our copy, with a toast', async () => {
    await ws.boot()
    await ws.openFolder()
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    await tick(900)
    folder.disk.tou = '{ not json'
    folder.disk.touModified = ++folder.disk.clock
    const backups = folder.disk.backups.length
    await ws.onForeground()
    expect(folder.disk.backups).toHaveLength(backups + 1)
    expect(folder.disk.backups.at(-1)).toBe('{ not json')
    const r = parseTou(folder.disk.tou!)
    expect(r.ok && r.index.files[BFS_NOTE]!.links).toHaveLength(3)
    expect(s().toasts.at(-1)).toMatchObject({
      kind: 'error',
      message: expect.stringMatching(
        /^The index file could not be read\. It was kept as tree-of-understanding\.\d{8}-\d{6}\.bak\.tou\.$/,
      ),
    })
    expect(s().save.state).toBe('saved')
    // a reload finds a good file: no second backup
    ws.dispose()
    store = createAppStore()
    ws = make()
    await ws.boot()
    await tick(0)
    expect(folder.disk.backups).toHaveLength(backups + 1)
  })
  it('the same broken bytes are backed up only once, even if writing our copy keeps failing', async () => {
    await ws.boot()
    await ws.openFolder()
    await tick(900)
    folder.disk.tou = '{ not json'
    folder.disk.touModified = ++folder.disk.clock
    folder.disk.failWrite = 'NoModificationAllowedError'
    const backups = folder.disk.backups.length
    await ws.onForeground()
    await tick(6000)
    await ws.rescan()
    expect(folder.disk.backups).toHaveLength(backups + 1)
  })
  it('backup names use the local date and time', () => {
    const evening = new Date(2026, 10, 15, 18, 8, 29).getTime()
    expect(backupTag(evening)).toBe('20261115-180829')
  })
  it('a dirty cache from a crashed session is written on the next boot', async () => {
    await ws.boot()
    await ws.openFolder()
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    await tick(150) // cached, not yet on disk
    ws.dispose()
    const writes = folder.disk.writes
    store = createAppStore()
    ws = make()
    await ws.boot()
    await tick(0)
    expect(folder.disk.writes).toBe(writes + 1)
    const r = parseTou(folder.disk.tou!)
    expect(r.ok && r.index.files[BFS_NOTE]!.links).toHaveLength(3)
  })
})

describe('files', () => {
  beforeEach(async () => {
    await ws.boot()
    await ws.openFolder()
  })
  it('getFile follows a rename that happened seconds ago', async () => {
    const old = folder.disk.files.get(BFS_NOTE)!
    folder.disk.files.delete(BFS_NOTE)
    folder.disk.files.set('Renamed.pdf', toWorkspaceFile('Renamed.pdf', old.size, old.modified))
    const file = await ws.getFile(BFS_NOTE)
    expect(file.name).toBe('Renamed.pdf')
  })
  it('getFile follows the rename of THAT file when several files were renamed at once', async () => {
    const renameOnDisk = (from: string, to: string) => {
      const old = folder.disk.files.get(from)!
      folder.disk.files.delete(from)
      folder.disk.files.set(to, toWorkspaceFile(to, old.size, old.modified))
    }
    // a second recorded file whose rename is applied BEFORE the BFS note's (renames run in path order)
    const otherFrom = 'Algorithms/Lectures/Lecture 9 - Dijkstra.pdf'
    if (!s().index.files[otherFrom]) s().setFileNote(otherFrom, true) // gives it a record
    const otherTo = `A first${otherFrom.slice(otherFrom.lastIndexOf('.'))}` // same extension
    renameOnDisk(otherFrom, otherTo)
    renameOnDisk(BFS_NOTE, 'Z renamed.pdf')
    const file = await ws.getFile(BFS_NOTE)
    expect(s().index.files[otherTo]).toBeDefined() // both renames were followed
    expect(file.name).toBe('Z renamed.pdf')
  })
  it('Demo mode refuses private files', async () => {
    s().setDemoMode(true)
    await expect(ws.getFile('Algorithms/Notes/Private diary.md')).rejects.toMatchObject({
      code: 'permission',
    })
  })
  it('confirmLink imports an outside file once and links in one undo step', async () => {
    const outside = new File(['hello'], 'From Desktop.pdf', { lastModified: T0 })
    s().proposeLink(
      [
        { status: 'inside', path: BFS_NOTE },
        { status: 'outside', file: outside },
      ],
      'c_dijkstra',
    )
    expect(await ws.confirmLink('example of')).toBe(2)
    expect(s().index.files['Inbox/From Desktop.pdf']).toMatchObject({
      size: 5,
      links: [{ conceptId: 'c_dijkstra', label: 'example of' }],
    })
    expect(s().past).toHaveLength(1)
    expect(s().pendingLink).toBeNull()
    expect(s().lastLinked?.paths).toEqual([BFS_NOTE, 'Inbox/From Desktop.pdf'])
    s().undo()
    expect(s().index.files['Inbox/From Desktop.pdf']).toBeUndefined()
    expect(s().scan.byPath.has('Inbox/From Desktop.pdf')).toBe(true) // the file stays in the folder
  })
  it('reset is undoable', async () => {
    s().deleteMap('m_algorithms')
    ws.resetWorkspace()
    expect(s().index.maps).toHaveLength(2)
    s().undo()
    expect(s().index.maps).toHaveLength(1)
  })
})

describe('read-only second tab', () => {
  it('shows the cached workspace and never scans, writes or switches workspace', async () => {
    await ws.boot()
    await ws.openFolder()
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    await tick(150) // cached as dirty, not yet on disk
    ws.dispose()
    const { writes, scans } = folder.disk
    store = createAppStore()
    ws = createWorkspaceController({
      store,
      cache: mem.api,
      datasets: { sample: dataset('sample'), scale: dataset('scale') },
      folderSupported: () => true,
      pickFolder: async () => folder.handle,
      folderProvider: () => folder.provider,
      sampleProvider: sampleProviderFake,
      acquireWriterLock: async () => false,
    })
    await ws.boot()
    await tick(6000)
    await ws.onForeground()
    await ws.flush()
    expect(s()).toMatchObject({ readOnly: true, booted: true, source: { id: 'folder' } })
    expect(s().index.files[BFS_NOTE]!.links).toHaveLength(3)
    expect(s().linkFile('Inbox/HW3_solutions.pdf', 'c_bfs')).toBe(false)
    expect(await ws.openFolder()).toBe('cancelled')
    await ws.openSample('sample')
    expect(s().source.id).toBe('folder')
    expect(folder.disk.writes).toBe(writes)
    expect(folder.disk.scans).toBe(scans)
  })
})

describe('R3: access persists, and one click reconnects (PLAN D28)', () => {
  it('prompt → Reconnect → granted: the cached workspace is browsable at once, then the folder is listed again', async () => {
    await ws.boot()
    await ws.openFolder()
    // every tab is closed; Chrome forgets the grant; a file is added in Finder meanwhile
    folder.disk.permission = 'prompt'
    folder.disk.files.set(
      'Algorithms/Notes/Heaps.md',
      toWorkspaceFile('Algorithms/Notes/Heaps.md', 640, T0 + 50),
    )
    const scans = folder.disk.scans
    await reopenApp()
    await tick(0)
    expect(s()).toMatchObject({ booted: true, connection: 'needs-permission', source: { id: 'folder' } })
    expect(s().scan.files).toHaveLength(4) // the last listing, from the cache
    expect(s().scan.fromCache).toBe(true)
    expect(s().index.files[BFS_NOTE]!.links).toHaveLength(2) // maps and links stay browsable
    expect(folder.disk.scans).toBe(scans) // no disk access without permission
    expect(folder.disk.requests).toBe(0) // boot never prompts: that needs a click
    // the student clicks Reconnect and chooses "Allow this time"
    folder.disk.answer = 'granted'
    expect(await ws.reconnect()).toBe('connected')
    expect(folder.disk.requests).toBe(1)
    expect(folder.disk.scans).toBe(scans + 1)
    expect(s().scan.fromCache).toBe(false)
    expect(s().scan.byPath.has('Algorithms/Notes/Heaps.md')).toBe(true)
    expect(s().index.files[BFS_NOTE]!.links).toHaveLength(2)
    // a reload in the same session keeps the grant: no banner and no prompt
    await reopenApp()
    await tick(0)
    expect(s().connection).toBe('connected')
    expect(folder.disk.requests).toBe(1)
  })
  it('"Don’t allow" keeps the cache and reports denied; "Try again" later succeeds', async () => {
    await ws.boot()
    await ws.openFolder()
    folder.disk.permission = 'prompt'
    await reopenApp()
    folder.disk.answer = 'denied'
    expect(await ws.reconnect()).toBe('denied')
    expect(s().scan.files).toHaveLength(4)
    folder.disk.permission = 'prompt'
    folder.disk.answer = 'granted'
    expect(await ws.reconnect()).toBe('connected')
  })
})

describe('opening a folder: progress, failure and the result toast', () => {
  it('reports listing → indexing, then clears the activity and says what was opened', async () => {
    await ws.boot()
    const seen: string[] = []
    const stop = store.subscribe((st) => {
      const a = st.activity
      const key = a ? `${a.kind}:${a.phase}:${a.found}` : 'idle'
      if (seen.at(-1) !== key) seen.push(key)
    })
    expect(await ws.openFolder()).toBe('opened')
    stop()
    expect(seen).toEqual(['open:listing:0', 'open:listing:4', 'open:indexing:4', 'idle'])
    expect(s().activity).toBeNull()
    expect(s().toasts.at(-1)).toMatchObject({ kind: 'success', message: 'Opened School · 4 files.' })
  })
  it('a folder that cannot be listed leaves the current workspace mounted and working', async () => {
    await ws.boot()
    s().linkFile(BFS_NOTE, 'c_dijkstra')
    folder.disk.failScan = 'NotFoundError'
    await expect(ws.openFolder()).rejects.toMatchObject({ code: 'not-found' })
    expect(s()).toMatchObject({ source: { id: 'sample' }, activity: null })
    expect(s().index.files[BFS_NOTE]!.links).toHaveLength(3)
    expect(s().linkFile('Inbox/HW3_solutions.pdf', 'c_bfs')).toBe(true) // still the live workspace
    await tick(150)
    expect(mem.db.indexes.get('sample')!.index.files['Inbox/HW3_solutions.pdf']).toBeDefined()
    expect(mem.db.active).toBe('sample')
  })
  it('a file renamed while the app was closed is followed as soon as the folder is opened again', async () => {
    await ws.boot()
    await ws.openFolder()
    await ws.openSample('sample')
    const old = folder.disk.files.get(BFS_NOTE)!
    folder.disk.files.delete(BFS_NOTE)
    const renamed = 'Algorithms/Notes/BFS (final).pdf'
    folder.disk.files.set(renamed, toWorkspaceFile(renamed, old.size, old.modified))
    await ws.openFolder()
    expect(s().index.files[BFS_NOTE]).toBeUndefined()
    expect(s().index.files[renamed]!.links).toHaveLength(2)
    const r = parseTou(folder.disk.tou!)
    expect(r.ok && Object.keys(r.index.files)).toContain(renamed)
  })
  it('browser storage failing mid-open still mounts the folder: the .tou on disk is the truth', async () => {
    await ws.boot()
    const refuse = async () => {
      throw new DOMException('quota', 'QuotaExceededError')
    }
    mem.api.putWorkspace = refuse
    mem.api.clearWorkspace = refuse
    expect(await ws.openFolder()).toBe('opened')
    expect(s()).toMatchObject({ source: { id: 'folder' }, connection: 'connected', activity: null })
    expect(parseTou(folder.disk.tou!)).toMatchObject({ ok: true })
    expect(ws.provider().source.kind).toBe('folder')
  })
  it('a rescan of a folder reports its progress and clears it', async () => {
    await ws.boot()
    await ws.openFolder()
    const phases: string[] = []
    const stop = store.subscribe((st) =>
      phases.push(st.activity ? `${st.activity.kind}:${st.activity.found}` : 'idle'),
    )
    await ws.rescan()
    stop()
    expect(phases).toContain('rescan:4')
    expect(s().activity).toBeNull()
  })
  it('switching to a sample workspace says so', async () => {
    await ws.boot()
    await ws.openFolder()
    await ws.openSample('scale')
    expect(s().source.id).toBe('scale')
    expect(s().toasts.at(-1)).toMatchObject({ kind: 'info', message: 'Switched to Scale test.' })
  })
})
