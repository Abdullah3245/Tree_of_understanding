// src/lib/persist/db.ts — IndexedDB cache (idb 8). One database, eight stores, every per-workspace record keyed by WorkspaceId.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type {
  FilePath,
  FileStamp,
  Preferences,
  ScanResult,
  TouIndex,
  WorkspaceId,
  WorkspaceLocal,
  WorkspaceSource,
} from '@/lib/model/types'

export const DB_NAME = 'tree-of-understanding'
export const DB_VERSION = 1

export interface WorkspaceRecord {
  id: WorkspaceId
  source: WorkspaceSource
  handle?: FileSystemDirectoryHandle
  touStamp: FileStamp | null
  anchor: number
  openedAt: number
}
export interface IndexRecord {
  id: WorkspaceId
  index: TouIndex
  dirty: boolean
  savedAt: number
} // dirty = newer than the .tou on disk
export interface ScanRecord extends ScanResult {
  id: WorkspaceId
}
export interface LocalRecord extends WorkspaceLocal {
  id: WorkspaceId
}
export interface TextRecord {
  ws: WorkspaceId
  path: FilePath
  size: number
  modified: number
  extractor: number
  text: string
  sections?: string[]
  extractedAt: number
  status?: 'empty' | 'failed' // D12: set when extraction produced no text or threw; absent = text extracted
}
export interface SearchRecord {
  id: WorkspaceId
  signature: string
  json: string
  builtAt: number
}
export interface BlobRecord {
  ws: WorkspaceId
  path: FilePath
  blob: Blob
  modified: number
}
export interface BootData {
  prefs: Preferences | undefined
  active: WorkspaceId | undefined
  workspace: WorkspaceRecord | undefined
  index: IndexRecord | undefined
  scan: ScanRecord | undefined
  local: LocalRecord | undefined
}

interface TouDB extends DBSchema {
  kv: { key: string; value: unknown }
  workspaces: { key: WorkspaceId; value: WorkspaceRecord }
  indexes: { key: WorkspaceId; value: IndexRecord }
  locals: { key: WorkspaceId; value: LocalRecord }
  scans: { key: WorkspaceId; value: ScanRecord }
  texts: { key: [WorkspaceId, FilePath]; value: TextRecord; indexes: { ws: WorkspaceId } }
  search: { key: WorkspaceId; value: SearchRecord }
  blobs: { key: [WorkspaceId, FilePath]; value: BlobRecord; indexes: { ws: WorkspaceId } }
}

let dbPromise: Promise<IDBPDatabase<TouDB>> | null = null
/** The connection once it is open (boot opens it). Writes use it directly, with no `await` before the transaction, so a
 *  put issued from a pagehide/beforeunload handler is already queued when the handler returns. */
let openDb: IDBPDatabase<TouDB> | null = null
export function getDb(): Promise<IDBPDatabase<TouDB>> {
  dbPromise ??= openDB<TouDB>(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('kv')
        for (const name of ['workspaces', 'indexes', 'locals', 'scans', 'search'] as const)
          db.createObjectStore(name, { keyPath: 'id' })
        db.createObjectStore('texts', { keyPath: ['ws', 'path'] }).createIndex('ws', 'ws')
        db.createObjectStore('blobs', { keyPath: ['ws', 'path'] }).createIndex('ws', 'ws')
      }
    },
    blocking() {
      void dbPromise?.then((d) => d.close())
      dbPromise = null
      openDb = null
    }, // another tab wants to upgrade
    terminated() {
      dbPromise = null
      openDb = null
    },
  })
  const opening = dbPromise
  void opening.then(
    (d) => {
      if (dbPromise === opening) openDb = d
    },
    () => undefined,
  )
  return dbPromise
}
export function resetDbForTests(): void {
  dbPromise = null
  openDb = null
}

/** Everything the first paint needs, in ONE read-only transaction (measured ≈ 2 ms for 520 files in Chrome 157). */
export async function loadBoot(forId?: WorkspaceId): Promise<BootData> {
  const db = await getDb()
  const tx = db.transaction(['kv', 'workspaces', 'indexes', 'locals', 'scans'], 'readonly')
  const kv = tx.objectStore('kv')
  const [prefs, active] = await Promise.all([
    kv.get('prefs') as Promise<Preferences | undefined>,
    kv.get('activeWorkspace') as Promise<WorkspaceId | undefined>,
  ])
  const id = forId ?? active ?? 'sample'
  const [workspace, index, scan, local] = await Promise.all([
    tx.objectStore('workspaces').get(id),
    tx.objectStore('indexes').get(id),
    tx.objectStore('scans').get(id),
    tx.objectStore('locals').get(id),
  ])
  await tx.done
  return { prefs, active, workspace, index, scan, local }
}

export const cache = {
  loadBoot,
  importStore(ws: WorkspaceId) {
    return {
      async list() {
        return (await getDb()).getAllFromIndex('blobs', 'ws', ws)
      },
      async put(rec: { path: FilePath; blob: Blob; modified: number }) {
        await (await getDb()).put('blobs', { ws, ...rec })
      },
    }
  },
  async putPrefs(prefs: Preferences) {
    const d = openDb ?? (await getDb())
    await d.put('kv', prefs, 'prefs')
  },
  async setActive(id: WorkspaceId) {
    const d = openDb ?? (await getDb())
    await d.put('kv', id, 'activeWorkspace')
  },
  async getWorkspace(id: WorkspaceId) {
    return (await getDb()).get('workspaces', id)
  },
  async putWorkspace(rec: WorkspaceRecord) {
    const d = openDb ?? (await getDb())
    await d.put('workspaces', rec)
  },
  async getIndex(id: WorkspaceId) {
    return (await getDb()).get('indexes', id)
  },
  async putIndex(id: WorkspaceId, index: TouIndex, dirty: boolean) {
    const d = openDb ?? (await getDb())
    await d.put('indexes', { id, index, dirty, savedAt: Date.now() })
  },
  async getScan(id: WorkspaceId) {
    return (await getDb()).get('scans', id)
  },
  async putScan(id: WorkspaceId, scan: ScanResult) {
    const d = openDb ?? (await getDb())
    await d.put('scans', { id, ...scan })
  },
  async getLocal(id: WorkspaceId) {
    return (await getDb()).get('locals', id)
  },
  async putLocal(id: WorkspaceId, local: WorkspaceLocal) {
    const d = openDb ?? (await getDb())
    await d.put('locals', { id, ...local })
  },
  async getTexts(ws: WorkspaceId) {
    return (await getDb()).getAllFromIndex('texts', 'ws', ws)
  },
  async getText(ws: WorkspaceId, path: FilePath) {
    return (await getDb()).get('texts', [ws, path])
  },
  async putTexts(records: TextRecord[]) {
    const tx = (await getDb()).transaction('texts', 'readwrite')
    for (const r of records) void tx.store.put(r)
    await tx.done
  },
  async moveText(ws: WorkspaceId, from: FilePath, to: FilePath) {
    const tx = (await getDb()).transaction('texts', 'readwrite')
    const rec = await tx.store.get([ws, from])
    if (rec) {
      void tx.store.delete([ws, from])
      void tx.store.put({ ...rec, path: to })
    }
    await tx.done
  },
  async deleteTexts(ws: WorkspaceId, paths: FilePath[]) {
    const tx = (await getDb()).transaction('texts', 'readwrite')
    for (const p of paths) void tx.store.delete([ws, p])
    await tx.done
  },
  async getSearch(ws: WorkspaceId) {
    return (await getDb()).get('search', ws)
  },
  async putSearch(rec: SearchRecord) {
    await (await getDb()).put('search', rec)
  },
  /** Drop every cached record of one workspace (folder replaced, sample reset). */
  async clearWorkspace(ws: WorkspaceId) {
    const db = await getDb()
    const tx = db.transaction(
      ['workspaces', 'indexes', 'locals', 'scans', 'search', 'texts', 'blobs'],
      'readwrite',
    )
    for (const name of ['workspaces', 'indexes', 'locals', 'scans', 'search'] as const)
      void tx.objectStore(name).delete(ws)
    for (const name of ['texts', 'blobs'] as const) {
      let cursor = await tx.objectStore(name).index('ws').openKeyCursor(ws)
      while (cursor) {
        void tx.objectStore(name).delete(cursor.primaryKey)
        cursor = await cursor.continue()
      }
    }
    await tx.done
  },
}
