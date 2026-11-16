// e2e/support/idb.ts — reads the app's IndexedDB directly (database 'tree-of-understanding', version 1), so a test can
// check what is really stored without going through the app's own code.
import type { Page } from '@playwright/test'

export const DB_NAME = 'tree-of-understanding'
export type WorkspaceSlot = 'sample' | 'scale' | 'folder'

/** One record, or undefined when the database, the store or the key does not exist yet. */
export async function idbGet<T>(page: Page, store: string, key: string): Promise<T | undefined> {
  return page.evaluate(
    async ({ name, storeName, id }) => {
      if (!(await indexedDB.databases()).some((db) => db.name === name)) return undefined
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      try {
        if (!db.objectStoreNames.contains(storeName)) return undefined
        return await new Promise<unknown>((resolve, reject) => {
          const request = db.transaction(storeName).objectStore(storeName).get(id)
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
      } finally {
        db.close()
      }
    },
    { name: DB_NAME, storeName: store, id: key },
  ) as Promise<T | undefined>
}

export interface StoredLink {
  conceptId: string
  label: string
}
export interface StoredIndex {
  maps: Array<{ id: string; name: string }>
  concepts: Array<{ id: string; mapId: string; name: string; x: number; y: number; unitId?: string }>
  edges: Array<{ id: string; mapId: string; from: string; to: string; label: string }>
  units: Array<{ id: string; mapId: string; name: string; collapsed: boolean }>
  files: Record<string, { links: StoredLink[]; private?: boolean; note?: boolean; starred?: boolean }>
}
/** The cached index document of a workspace slot (written in the same task as every change). */
export async function readIndex(
  page: Page,
  slot: WorkspaceSlot = 'sample',
): Promise<StoredIndex | undefined> {
  return (await idbGet<{ index: StoredIndex }>(page, 'indexes', slot))?.index
}
/** Paths of the last listing of a workspace slot. */
export async function readScanPaths(page: Page, slot: WorkspaceSlot = 'sample'): Promise<string[]> {
  return ((await idbGet<{ files: Array<{ path: string }> }>(page, 'scans', slot))?.files ?? []).map(
    (f) => f.path,
  )
}
export const readPrefs = (page: Page) => idbGet<Record<string, unknown>>(page, 'kv', 'prefs')
export const readActiveWorkspace = (page: Page) => idbGet<WorkspaceSlot>(page, 'kv', 'activeWorkspace')
/** Links of one file as stored, e.g. ['c_bfs', 'c_shortest', 'c_dijkstra']. */
export async function storedLinks(
  page: Page,
  path: string,
  slot: WorkspaceSlot = 'sample',
): Promise<string[]> {
  return ((await readIndex(page, slot))?.files[path]?.links ?? []).map((link) => link.conceptId)
}

/**
 * Number of files of a workspace slot whose text was extracted and saved for the search index (the `texts` store,
 * records without an `empty` / `failed` status). R9 at 300+ files (PLAN D22).
 */
export async function countIndexedTexts(page: Page, slot: WorkspaceSlot): Promise<number> {
  return page.evaluate(
    async ({ name, ws }) => {
      if (!(await indexedDB.databases()).some((db) => db.name === name)) return 0
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      try {
        if (!db.objectStoreNames.contains('texts')) return 0
        const records = await new Promise<Array<{ status?: string }>>((resolve, reject) => {
          const request = db.transaction('texts').objectStore('texts').index('ws').getAll(ws)
          request.onsuccess = () => resolve(request.result as Array<{ status?: string }>)
          request.onerror = () => reject(request.error)
        })
        return records.filter((r) => !r.status).length
      } finally {
        db.close()
      }
    },
    { name: DB_NAME, ws: slot },
  )
}

/**
 * Every string kept in local state that could hold a secret: all values of the `kv`, `locals` and `workspaces` stores,
 * localStorage and sessionStorage. Used to prove the passcode digits are stored nowhere (R11).
 */
export async function localStrings(page: Page): Promise<string[]> {
  return page.evaluate(async (name) => {
    const out: string[] = []
    const collect = (value: unknown, depth = 0): void => {
      if (typeof value === 'string') out.push(value)
      else if (value && typeof value === 'object' && depth < 8)
        for (const [key, inner] of Object.entries(value)) {
          out.push(key)
          collect(inner, depth + 1)
        }
    }
    for (const storage of [localStorage, sessionStorage])
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i) ?? ''
        out.push(key, storage.getItem(key) ?? '')
      }
    if (!(await indexedDB.databases()).some((db) => db.name === name)) return out
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      for (const storeName of ['kv', 'locals', 'workspaces'].filter((s) => db.objectStoreNames.contains(s))) {
        const store = db.transaction(storeName).objectStore(storeName)
        const [keys, values] = await Promise.all(
          [store.getAllKeys(), store.getAll()].map(
            (request) =>
              new Promise<unknown[]>((resolve, reject) => {
                request.onsuccess = () => resolve(request.result as unknown[])
                request.onerror = () => reject(request.error)
              }),
          ),
        )
        collect(keys)
        collect(values)
      }
    } finally {
      db.close()
    }
    return out
  }, DB_NAME)
}
