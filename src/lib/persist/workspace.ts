// src/lib/persist/workspace.ts — the workspace controller: boot, open/reconnect, scan + reconcile, autosave of the .tou file,
// external-modification handling. Owns the (non-serialisable) provider; the store only holds plain state.
import type { StoreApi } from 'zustand'
import { TOAST } from '@/lib/copy'
import { openFileInNewTab, type OpenResult } from '@/lib/fs/open'
import { FsError, toFsError, type FileSystemProvider, type WatchEvent } from '@/lib/fs/provider'
import type { ImportStore, SampleDataset } from '@/lib/fs/sampleProvider'
import { sanitizePreferences } from '@/lib/model/prefs'
import { parseTou, serializeIndex } from '@/lib/model/validate'
import {
  DEFAULT_PREFERENCES,
  EMPTY_LOCAL,
  type ConnectionState,
  type FilePath,
  type FileStamp,
  type Preferences,
  type ScanResult,
  type TouIndex,
  type WorkspaceId,
  type WorkspaceLocal,
} from '@/lib/model/types'
import { HISTORY_LABEL, STORE_TOAST } from '@/lib/store/messages'
import type { AppState } from '@/lib/store/types'
import { selectView } from '@/lib/store/view'
import type { BootData, IndexRecord, LocalRecord, ScanRecord, WorkspaceRecord } from '@/lib/persist/db'

/** 0 = every commit reaches IndexedDB in the same task (a microtask coalesces one task's commits), so a reload or a
 *  closed tab straight after "Linked to …" can never lose the link. The .tou write is still debounced. */
export const IDB_DEBOUNCE_MS = 0
export const TOU_DEBOUNCE_MS = 800
export const TOU_MAX_WAIT_MS = 5000
export const RETRY_DELAYS_MS = [1000, 3000, 10_000]
export const FOCUS_RESCAN_MS = 5000

/** The slice of lib/persist/db.ts the controller needs (injectable → unit tests run without IndexedDB). */
export interface CacheApi {
  loadBoot(id?: WorkspaceId): Promise<BootData>
  putPrefs(prefs: Preferences): Promise<void>
  setActive(id: WorkspaceId): Promise<void>
  getWorkspace(id: WorkspaceId): Promise<WorkspaceRecord | undefined>
  putWorkspace(rec: WorkspaceRecord): Promise<void>
  getIndex(id: WorkspaceId): Promise<IndexRecord | undefined>
  putIndex(id: WorkspaceId, index: TouIndex, dirty: boolean): Promise<void>
  getScan(id: WorkspaceId): Promise<ScanRecord | undefined>
  putScan(id: WorkspaceId, scan: ScanResult): Promise<void>
  getLocal(id: WorkspaceId): Promise<LocalRecord | undefined>
  putLocal(id: WorkspaceId, local: WorkspaceLocal): Promise<void>
  moveText(ws: WorkspaceId, from: FilePath, to: FilePath): Promise<void>
  clearWorkspace(ws: WorkspaceId): Promise<void>
  importStore(ws: WorkspaceId): ImportStore
}
export interface WorkspaceDeps {
  store: StoreApi<AppState>
  cache: CacheApi
  datasets: Record<'sample' | 'scale', SampleDataset>
  folderSupported: () => boolean
  acquireWriterLock?: () => Promise<boolean> // default: always the writer (tests); the app passes lib/persist/writerLock
  pickFolder: () => Promise<FileSystemDirectoryHandle>
  folderProvider: (handle: FileSystemDirectoryHandle) => FileSystemProvider
  sampleProvider: (
    dataset: SampleDataset,
    options: { anchor: number; imports: ImportStore },
  ) => FileSystemProvider
  now?: () => number
}

const sameStamp = (a: FileStamp | null, b: FileStamp | null) =>
  !!a && !!b && a.size === b.size && a.modified === b.modified
const pad = (n: number) => String(n).padStart(2, '0')
/** `20261115-180829` in the student's own time zone: an evening backup is labelled with today's date, not tomorrow's. */
export function backupTag(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
}

export function createWorkspaceController(deps: WorkspaceDeps) {
  const { store, cache, datasets } = deps
  const now = deps.now ?? Date.now
  const get = () => store.getState()

  let provider: FileSystemProvider | null = null
  let record: WorkspaceRecord | null = null
  let savedIndex: TouIndex | null = null // the exact object last written to / read from disk (or cache, for samples)
  let idbQueued = false
  let mounts = 0 // bumped by unmount(): a save queued for the previous workspace is dropped
  let backedUp: string | null = null // the unreadable .tou text we last kept a copy of (one backup per bad version)
  let touTimer: ReturnType<typeof setTimeout> | undefined
  let maxTimer: ReturnType<typeof setTimeout> | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let writing = false
  let again = false
  let failures = 0
  let lastScanAt = 0
  let stopWatch: (() => void) | null = null
  let scanAbort: AbortController | null = null
  const unsubscribe: Array<() => void> = []

  const id = (): WorkspaceId => record?.id ?? 'sample'
  const need = (): FileSystemProvider => {
    if (!provider) throw new FsError('unknown', 'Workspace is not ready.')
    return provider
  }
  const tag = () => backupTag(now())

  /* ── saving ─────────────────────────────────────────────────────────────── */
  /** Starts the IndexedDB put synchronously (the cache keeps its connection open), so it is already queued when a
   *  pagehide/beforeunload handler returns. */
  async function saveToCache(): Promise<void> {
    idbQueued = false
    const { index } = get()
    const writable = need().capabilities.writeIndex
    await cache.putIndex(id(), index, writable && index !== savedIndex)
    if (!writable) {
      savedIndex = index
      if (get().index === index) get().setSave({ state: 'saved', savedAt: now(), error: null })
    }
  }
  function onDocumentChanged(): void {
    if (get().index === savedIndex) return // loaded from disk/cache: nothing to save
    get().setSave({ state: 'pending' })
    if (!idbQueued) {
      idbQueued = true
      const mount = mounts
      queueMicrotask(() => {
        if (idbQueued && mount === mounts && provider) void saveToCache().catch(() => undefined)
      })
    }
    if (!need().capabilities.writeIndex) return
    clearTimeout(touTimer)
    touTimer = setTimeout(() => void writeIndexFile(), TOU_DEBOUNCE_MS)
    maxTimer ??= setTimeout(() => void writeIndexFile(), TOU_MAX_WAIT_MS)
  }
  /** Returns true when it settled the situation itself (adopted the disk version or raised a conflict). */
  async function handleExternalChange(): Promise<boolean> {
    const disk = await need().readIndex()
    if (!disk || !record) return false
    const parsed = parseTou(disk.text)
    if (!parsed.ok) {
      // unreadable file: keep it once, then let our version replace it (the caller writes the .tou straight away)
      if (backedUp !== disk.text) {
        const name = await need().backupIndex(disk.text, tag())
        backedUp = disk.text
        get().pushToast({ kind: 'error', message: STORE_TOAST.indexUnreadable(name) })
      }
      record.touStamp = disk.stamp
      savedIndex = null // our copy is now newer than the file on disk, even if nothing changed in the app
      return false
    }
    const mine = get().index
    if (serializeIndex(parsed.index) === serializeIndex(mine)) {
      record.touStamp = disk.stamp
      savedIndex = mine
    } else if (mine === savedIndex) {
      record.touStamp = disk.stamp
      savedIndex = parsed.index
      get().loadIndex(parsed.index)
      get().pushToast({ kind: 'info', message: STORE_TOAST.indexLoaded })
    } else {
      get().setExternalChange({ diskUpdatedAt: parsed.index.updatedAt })
      get().setSave({ state: 'local-only' })
      await saveToCache()
      return true
    }
    await cache.putWorkspace(record)
    await cache.putIndex(id(), get().index, false)
    get().setSave({ state: 'saved', savedAt: now(), error: null })
    return true
  }
  async function writeIndexFile(): Promise<void> {
    clearTimeout(touTimer)
    clearTimeout(maxTimer)
    touTimer = maxTimer = undefined
    const p = need()
    if (get().readOnly) return // a read-only tab never writes
    if (!p.capabilities.writeIndex || !record) return saveToCache()
    if (writing) {
      again = true
      return
    }
    writing = true
    try {
      if (get().connection !== 'connected' || get().externalChange) {
        get().setSave({ state: 'local-only' })
        return await saveToCache()
      }
      if (get().index === savedIndex) return
      get().setSave({ state: 'saving' })
      const disk = await p.statIndex()
      if (disk && record.touStamp && !sameStamp(disk, record.touStamp) && (await handleExternalChange()))
        return
      const index = get().index
      record.touStamp = await p.writeIndex(serializeIndex(index))
      savedIndex = index
      failures = 0
      await cache.putWorkspace(record)
      await cache.putIndex(id(), index, get().index !== index)
      get().setSave(
        get().index === index ? { state: 'saved', savedAt: now(), error: null } : { state: 'pending' },
      )
    } catch (e) {
      await onFsFailure(toFsError(e), true)
    } finally {
      writing = false
      if (again) {
        again = false
        void writeIndexFile()
      }
    }
  }
  async function onFsFailure(error: FsError, duringWrite: boolean): Promise<void> {
    if (duringWrite) await saveToCache().catch(() => undefined) // the browser copy is the safety net
    if (error.code === 'permission') {
      get().setConnection('needs-permission')
      if (duringWrite) get().setSave({ state: 'local-only', error: null })
    } else if (error.code === 'not-found' || error.code === 'folder-missing') {
      get().setConnection('missing')
      if (duringWrite) get().setSave({ state: 'local-only', error: null })
    } else if (duringWrite && error.code !== 'quota' && failures < RETRY_DELAYS_MS.length) {
      get().setSave({ state: 'pending' })
      clearTimeout(retryTimer)
      retryTimer = setTimeout(() => void writeIndexFile(), RETRY_DELAYS_MS[failures++])
    } else if (duringWrite) {
      const message = error.code === 'quota' ? STORE_TOAST.diskFull : error.message
      get().setSave({ state: 'error', error: message })
      get().pushToast({ kind: 'error', message: STORE_TOAST.indexWriteFailed })
    } else {
      get().setScanStatus('error')
    }
  }

  /* ── scanning + disk sync ───────────────────────────────────────────────── */
  /** Lists the folder again and follows renames; returns the renames that were followed. */
  async function rescan(): Promise<Array<{ from: FilePath; to: FilePath }>> {
    scanAbort?.abort()
    const abort = (scanAbort = new AbortController())
    const p = need()
    const folder = p.source.kind === 'folder'
    const started = performance.now()
    get().setScanStatus('scanning')
    const report = (found: number) =>
      folder &&
      !abort.signal.aborted &&
      get().setActivity({ kind: 'rescan', name: p.source.name, phase: 'listing', found, startedAt: started })
    try {
      report(0)
      const scan = await p.scan({ signal: abort.signal, onProgress: report })
      lastScanAt = now()
      const renames = get().setScan(scan)
      await cache.putScan(id(), scan)
      for (const r of renames) await cache.moveText(id(), r.from, r.to)
      return renames
    } catch (e) {
      const error = toFsError(e)
      if (error.code !== 'cancelled') await onFsFailure(error, false)
      throw error
    } finally {
      if (get().activity?.kind === 'rescan' && scanAbort === abort) get().setActivity(null)
    }
  }
  async function checkIndexFile(): Promise<void> {
    const p = need()
    if (!p.capabilities.writeIndex || !record) return
    const disk = await p.statIndex()
    if (!disk || sameStamp(disk, record.touStamp)) {
      if (!disk || get().index !== savedIndex) {
        if (!disk) savedIndex = null // deleted outside the app → write it again
        await writeIndexFile()
      }
      return
    }
    if (!(await handleExternalChange())) await writeIndexFile()
  }
  const onWatch = (event: WatchEvent): void =>
    void (event.changed ? sync() : checkIndexFile().catch((e) => onFsFailure(toFsError(e), false))).catch(
      () => undefined,
    )
  async function sync(): Promise<void> {
    if (get().readOnly) return
    try {
      await rescan()
      await checkIndexFile()
      stopWatch ??= need().watch(onWatch)
    } catch {
      /* state already updated by onFsFailure */
    }
  }

  /* ── mounting a workspace ───────────────────────────────────────────────── */
  function unmount(): void {
    scanAbort?.abort()
    stopWatch?.()
    stopWatch = null
    for (const t of [touTimer, maxTimer, retryTimer]) clearTimeout(t)
    touTimer = maxTimer = retryTimer = undefined
    idbQueued = false
    mounts++
    provider?.dispose()
    provider = null
  }
  async function mountSample(which: 'sample' | 'scale', boot: BootData, prefs: Preferences): Promise<void> {
    const dataset = datasets[which]
    record = boot.workspace ?? {
      id: which,
      source: { id: which, kind: 'sample', name: dataset.name },
      touStamp: null,
      anchor: now(),
      openedAt: now(),
    }
    provider = deps.sampleProvider(dataset, { anchor: record.anchor, imports: cache.importStore(which) })
    let scan: ScanResult | undefined = boot.scan
    let index = boot.index?.index
    if (!scan || !index) {
      scan = await provider.scan() // builds every sample file once (≈ 45 ms for the 83 course files)
      index ??= dataset.buildIndex(scan.files)
      await cache.putWorkspace(record)
      await cache.putScan(which, scan)
      await cache.putIndex(which, index, false)
    }
    await cache.setActive(which)
    savedIndex = index
    get().hydrate({
      source: record.source,
      index,
      scan,
      local: boot.local ?? dataset.initialLocal?.(record.anchor) ?? EMPTY_LOCAL,
      prefs,
      connection: 'connected',
    })
  }
  async function mountFolder(boot: BootData, prefs: Preferences): Promise<void> {
    record = boot.workspace!
    provider = deps.folderProvider(record.handle!)
    const index = boot.index?.index ?? datasets.sample.buildIndex(boot.scan?.files ?? [], record.source.name)
    savedIndex = boot.index && !boot.index.dirty ? index : null
    const permission = await provider.queryPermission()
    get().hydrate({
      source: record.source,
      index,
      scan: boot.scan ?? null,
      local: boot.local ?? EMPTY_LOCAL,
      prefs,
      connection: permission === 'granted' ? 'connected' : 'needs-permission',
    })
    if (savedIndex === null) get().setSave({ state: 'local-only' })
    if (permission === 'granted') setTimeout(() => void sync(), 0) // after first paint
  }

  return {
    /** Await once in main.tsx before createRoot().render(): one IndexedDB read, no disk access on the critical path. */
    async boot(): Promise<void> {
      let boot: BootData = {
        prefs: undefined,
        active: undefined,
        workspace: undefined,
        index: undefined,
        scan: undefined,
        local: undefined,
      }
      try {
        boot = await cache.loadBoot()
      } catch {
        get().pushToast({ kind: 'error', message: STORE_TOAST.storageUnavailable })
      }
      const prefs = sanitizePreferences(boot.prefs) // D12: every stored field is type-checked against its default
      const writer = deps.acquireWriterLock ? await deps.acquireWriterLock() : true
      if (boot.active === 'folder' && boot.workspace?.handle && deps.folderSupported())
        await mountFolder(boot, prefs)
      else {
        const which = boot.active === 'scale' ? 'scale' : 'sample'
        await mountSample(
          which,
          boot.active === which ? boot : await cache.loadBoot(which).catch(() => boot),
          prefs,
        )
      }
      get().setReadOnly(!writer)
      if (!writer) return // read-only tab: shows the cached workspace, saves nothing
      unsubscribe.push(
        store.subscribe((s, prev) => {
          if (s.index !== prev.index) onDocumentChanged()
          if (s.prefs !== prev.prefs) void cache.putPrefs(s.prefs)
          if (s.local !== prev.local) void cache.putLocal(id(), s.local)
        }),
      )
    },
    /** Click handler only. Picker → list the folder → read or create the .tou → hydrate. Until the new folder has been
     *  listed and its index read, the current workspace stays mounted, so a failure leaves the app as it was. */
    async openFolder(): Promise<'opened' | 'cancelled' | 'unsupported'> {
      if (!deps.folderSupported()) return 'unsupported'
      if (get().readOnly) return 'cancelled'
      let handle: FileSystemDirectoryHandle
      try {
        handle = await deps.pickFolder()
      } catch (e) {
        if (toFsError(e).code === 'cancelled') return 'cancelled'
        throw e
      }
      const startedAt = performance.now()
      const progress = (phase: 'listing' | 'indexing', found: number) =>
        get().setActivity({ kind: 'open', name: handle.name, phase, found, startedAt })
      progress('listing', 0)
      const next = deps.folderProvider(handle)
      let scan: ScanResult
      let disk: Awaited<ReturnType<FileSystemProvider['readIndex']>>
      let parsed: ReturnType<typeof parseTou> | null
      let backupName: string | null = null
      try {
        if (provider) await this.flush().catch(() => undefined) // our pending edits reach their own folder first
        scan = await next.scan({ onProgress: (found) => progress('listing', found) })
        progress('indexing', scan.files.length)
        disk = await next.readIndex()
        parsed = disk ? parseTou(disk.text) : null
        // an unreadable or newer .tou is kept next to itself BEFORE anything can replace it (and before we unmount)
        if (disk && !parsed?.ok) {
          backupName = await next.backupIndex(disk.text, tag())
          backedUp = disk.text
        }
      } catch (e) {
        next.dispose()
        get().setActivity(null)
        throw toFsError(e)
      }
      // From here on the new folder is mounted even if the browser cache fails (it is a copy; the .tou is the truth),
      // so a storage error can never leave the app with no workspace at all.
      const cached = <T>(work: Promise<T>): Promise<T | undefined> => work.catch(() => undefined)
      const previous = await cached(cache.getWorkspace('folder'))
      const same = !!previous?.handle && (await previous.handle.isSameEntry(handle).catch(() => false))
      try {
        unmount()
        provider = next
        // the last listing of this folder: a file already in it cannot be the new name of a file that moved
        const listedBefore = same ? ((await cached(cache.getScan('folder')))?.files ?? null) : null
        if (!same) await cached(cache.clearWorkspace('folder'))
        lastScanAt = now()
        let index: TouIndex
        let needsWrite = true
        if (parsed?.ok) {
          index = parsed.index
          needsWrite = parsed.repairs.length > 0 || parsed.migratedFrom !== null
        } else {
          if (backupName) get().pushToast({ kind: 'error', message: STORE_TOAST.indexUnreadable(backupName) })
          index =
            (same ? (await cached(cache.getIndex('folder')))?.index : undefined) ??
            datasets.sample.buildIndex(scan.files, handle.name)
        }
        record = {
          id: 'folder',
          source: next.source,
          handle,
          touStamp: disk?.stamp ?? null,
          anchor: 0,
          openedAt: now(),
        }
        await cached(cache.putWorkspace(record))
        await cached(cache.putScan('folder', scan))
        await cached(cache.putIndex('folder', index, needsWrite))
        await cached(cache.setActive('folder'))
        savedIndex = needsWrite ? null : index
        // the sample's persona ("Jimmy Chen") is not the student who just opened their own folder
        const prefs =
          get().prefs.studentName === DEFAULT_PREFERENCES.studentName
            ? { ...get().prefs, studentName: '' }
            : get().prefs
        const local = same ? await cached(cache.getLocal('folder')) : undefined
        get().hydrate({
          source: record.source,
          index,
          scan,
          local: local ?? EMPTY_LOCAL,
          prefs,
          connection: 'connected',
        })
        // reconcile: a file renamed while the app was closed keeps its links (R4), and its cached text follows it
        for (const r of get().setScan(scan, false, listedBefore))
          await cached(cache.moveText('folder', r.from, r.to))
        get().setActivity(null)
        get().pushToast({
          kind: 'success',
          message: STORE_TOAST.folderOpened(handle.name, scan.files.length),
        })
        if (needsWrite || get().index !== index) await writeIndexFile()
        stopWatch = next.watch(onWatch)
        return 'opened'
      } finally {
        if (get().activity?.kind === 'open') get().setActivity(null)
      }
    },
    async openSample(which: 'sample' | 'scale' = 'sample'): Promise<void> {
      if (get().readOnly) return
      const from = get().source.id
      if (provider) await this.flush().catch(() => undefined)
      unmount()
      await mountSample(which, await cache.loadBoot(which), get().prefs)
      if (from !== which)
        get().pushToast({ kind: 'info', message: STORE_TOAST.sampleOpened(get().source.name) })
    },
    /** Click handler only: shows Chrome's "Allow this time / Allow on every visit / Don't allow" prompt. */
    async reconnect(): Promise<ConnectionState> {
      const state = await need()
        .requestPermission()
        .catch(() => 'prompt' as PermissionState)
      if (state === 'granted') {
        get().setConnection('connected')
        await sync()
      } else if (state === 'denied') get().setConnection('denied')
      return get().connection
    },
    /** visibilitychange→visible and window focus. */
    async onForeground(): Promise<void> {
      const p = need()
      if (p.source.kind !== 'folder' || get().connection === 'missing') return
      const state = await p.queryPermission()
      if (state !== 'granted') return get().setConnection(state === 'denied' ? 'denied' : 'needs-permission')
      get().setConnection('connected')
      if (!p.capabilities.watch || now() - lastScanAt > FOCUS_RESCAN_MS) await sync()
      else await checkIndexFile().catch((e) => onFsFailure(toFsError(e), false))
    },
    rescan: () => sync(),
    async flush(): Promise<void> {
      if (get().index === savedIndex || get().readOnly) return
      await saveToCache()
      await writeIndexFile()
    },
    async resolveExternalChange(choice: 'disk' | 'mine'): Promise<void> {
      const p = need()
      const disk = await p.readIndex()
      if (!disk || !record) {
        get().setExternalChange(null)
        return writeIndexFile()
      }
      const parsed = parseTou(disk.text)
      // The conflict is cleared only after the backup exists: if a step throws, the dialog stays up with its error.
      if (choice === 'disk' && parsed.ok) {
        const name = await p.backupIndex(serializeIndex(get().index), tag())
        get().setExternalChange(null)
        record.touStamp = disk.stamp
        savedIndex = parsed.index
        get().loadIndex(parsed.index)
        await cache.putWorkspace(record)
        await cache.putIndex(id(), parsed.index, false)
        get().setSave({ state: 'saved', savedAt: now(), error: null })
        get().pushToast({ kind: 'info', message: STORE_TOAST.indexKeptDisk(name) })
      } else {
        await p.backupIndex(disk.text, tag())
        record.touStamp = await p.statIndex()
        get().setExternalChange(null) // writeIndexFile refuses while a conflict is open
        await writeIndexFile()
      }
    },
    /** Undoable. Sample: starter maps + links. Folder: starter maps, links only for paths that exist in the folder. */
    resetWorkspace(): void {
      const dataset = record?.id === 'scale' ? datasets.scale : datasets.sample
      get().replaceIndex(
        HISTORY_LABEL.reset,
        dataset.buildIndex(get().scan.files, get().source.kind === 'folder' ? get().source.name : undefined),
        { toast: TOAST.workspaceReset },
      )
    },
    async getFile(path: FilePath): Promise<File> {
      const s = get()
      if (s.prefs.demoMode && s.index.files[path]?.private)
        throw new FsError('permission', 'Hidden in Demo mode.')
      try {
        return await need().getFile(path)
      } catch (e) {
        const error = toFsError(e)
        if (error.code === 'permission') get().setConnection('needs-permission')
        if (error.code !== 'not-found' && error.code !== 'changed') throw error
        // renamed outside the app a moment ago? reconcile, then try THIS record's new path (never another rename's)
        const moved = (await rescan()).find((r) => r.from === path)?.to
        if (!moved || !get().scan.byPath.has(moved)) throw error
        return need().getFile(moved)
      }
    },
    /** Click handler only. */
    async openFile(path: FilePath): Promise<OpenResult> {
      const entry = selectView(get()).fileByPath.get(path)
      if (!entry || entry.missing) throw new FsError('not-found', 'This file is not in the folder any more.')
      if (entry.locked) throw new FsError('permission', 'This file is locked. Unlock it first.')
      if (get().connection === 'needs-permission') await this.reconnect()
      const result = await openFileInNewTab(await this.getFile(path), entry)
      get().recordOpened(path)
      if (result === 'blocked') get().pushToast({ kind: 'error', message: STORE_TOAST.popupBlocked })
      return result
    },
    /** Copies outside files INTO the workspace (Inbox/), once. Returns their workspace paths. */
    async importFiles(files: File[], opts: { toast?: boolean } = {}): Promise<FilePath[]> {
      const added = []
      for (const file of files) added.push(await need().importFile(file))
      if (opts.toast !== false && added.length)
        get().pushToast({ kind: 'success', message: TOAST.filesAdded(added.length) })
      get().upsertScanFiles(added)
      await cache.putScan(id(), {
        files: get().scan.files,
        scannedAt: now(),
        durationMs: 0,
        truncated: get().scan.truncated,
      })
      return added.map((f) => f.path)
    },
    /** Confirms the relationship-label popover: imports outside files first, then links everything in one undo step. */
    async confirmLink(label: string): Promise<number> {
      const pending = get().pendingLink
      if (!pending) return 0
      const inside = pending.files.flatMap((f) => (f.status === 'inside' ? [f.path] : []))
      const outside = pending.files.flatMap((f) => (f.status === 'outside' ? [f.file] : []))
      const paths = [...inside, ...(outside.length ? await this.importFiles(outside, { toast: false }) : [])]
      const linked = get().linkFiles(paths, pending.conceptId, label)
      get().markLinked(paths, pending.conceptId)
      return linked
    },
    provider: need,
    dispose(): void {
      unsubscribe.splice(0).forEach((u) => u())
      unmount()
    },
  }
}
export type WorkspaceController = ReturnType<typeof createWorkspaceController>
