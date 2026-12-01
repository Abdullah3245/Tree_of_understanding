import { describe, expect, it, vi } from 'vitest'
import { FsError } from '@/lib/fs/provider'
import { toWorkspaceFile } from '@/lib/model/paths'
import {
  DEFAULT_PREFERENCES,
  EMPTY_LOCAL,
  type FilePath,
  type TouIndex,
  type WorkspaceFile,
  type WorkspaceId,
} from '@/lib/model/types'
import type { SearchRecord, TextRecord } from '@/lib/persist/db'
import { hashFilePassword } from '@/lib/privacy/passcode'
import { createAppStore } from '@/lib/store'
import type { ExtractOutcome, Extractor } from '@/lib/search/extractClient'
import type { ExtractKind } from '@/lib/search/extractText'
import { parseQuery } from '@/lib/search/query'
import { createSearchService, type SearchCache } from '@/lib/search/service'
import { INITIAL_SEARCH_STATUS, useSearchStore } from '@/lib/search/store'
import { starter } from '@/test/fixtures'

const T = Date.UTC(2026, 10, 10)
const A = 'Algorithms/Lecture 9.pdf'
const B = 'Downloads/notes (1).md'
const C = 'Biology/Cell.png'
const D = 'Downloads/handout.docx'
const TEXT: Record<string, string> = {
  [A]: 'A priority queue holds the frontier of the search.',
  [B]: 'Merge sort splits the list and merges sorted halves.',
  [D]: 'The double helix carries the genetic code.',
}
const scanOf = (overrides: Partial<Record<FilePath, Partial<WorkspaceFile>>> = {}): WorkspaceFile[] =>
  [A, B, C, D]
    .map((p, i) => ({ ...toWorkspaceFile(p, 100 + i, T - i * 1000), ...overrides[p] }))
    .sort((a, b) => a.path.localeCompare(b.path))

function indexWithLinks(): TouIndex {
  const index = starter()
  index.files = {
    [A]: {
      size: 100,
      modified: T,
      links: [{ conceptId: 'c_dijkstra', label: 'part of', createdAt: '2026-11-10T00:00:00.000Z' }],
    },
  }
  return index
}

function memoryCache() {
  const texts = new Map<string, TextRecord>()
  const search = new Map<WorkspaceId, SearchRecord>()
  const key = (ws: string, p: string) => `${ws}\n${p}`
  const cache = {
    getTexts: vi.fn(async (ws: WorkspaceId) => [...texts.values()].filter((t) => t.ws === ws)),
    getText: vi.fn(async (ws: WorkspaceId, p: FilePath) => texts.get(key(ws, p))),
    putTexts: vi.fn(async (records: TextRecord[]) => {
      for (const r of records) texts.set(key(r.ws, r.path), r)
    }),
    deleteTexts: vi.fn(async (ws: WorkspaceId, paths: FilePath[]) => {
      for (const p of paths) texts.delete(key(ws, p))
    }),
    getSearch: vi.fn(async (ws: WorkspaceId) => search.get(ws)),
    putSearch: vi.fn(async (rec: SearchRecord) => {
      search.set(rec.id, rec)
    }),
  } satisfies SearchCache
  const move = (ws: WorkspaceId, from: FilePath, to: FilePath) => {
    const rec = texts.get(key(ws, from))
    if (!rec) return
    texts.delete(key(ws, from))
    texts.set(key(ws, to), { ...rec, path: to })
  }
  return { cache, texts, search, move }
}

function fakeExtractor(opts: { fail?: Set<string>; hold?: Promise<void> } = {}) {
  const calls: string[] = []
  const extractor: Extractor = {
    async extract(_kind: ExtractKind, data: ArrayBuffer): Promise<ExtractOutcome> {
      const text = new TextDecoder().decode(data)
      calls.push(text)
      await opts.hold
      if ([...(opts.fail ?? [])].some((p) => TEXT[p] === text)) return { ok: false, reason: 'corrupt', ms: 1 }
      return { ok: true, text, pages: 1, truncated: false, ms: 1 }
    },
    dispose() {},
  }
  return { extractor, calls }
}

function setup(
  opts: {
    cache?: ReturnType<typeof memoryCache>
    fail?: Set<string>
    hold?: Promise<void>
    deny?: Set<FilePath>
  } = {},
) {
  useSearchStore.setState({ ...INITIAL_SEARCH_STATUS })
  const store = createAppStore()
  store.getState().hydrate({
    source: { id: 'sample', kind: 'sample', name: 'Sample workspace' },
    index: indexWithLinks(),
    scan: { files: scanOf(), scannedAt: T, durationMs: 1, truncated: false },
    local: EMPTY_LOCAL,
    prefs: DEFAULT_PREFERENCES,
    connection: 'connected',
  })
  const mem = opts.cache ?? memoryCache()
  const ex = fakeExtractor(opts)
  const reads: FilePath[] = []
  const service = createSearchService({
    store,
    cache: mem.cache,
    readFile: async (path) => {
      reads.push(path)
      if (opts.deny?.has(path)) throw new FsError('permission', 'Permission needed')
      const bytes = new TextEncoder().encode(TEXT[path] ?? '').buffer as ArrayBuffer
      const blob = { arrayBuffer: async () => bytes.slice(0), slice: () => blob }
      return blob as unknown as File
    },
    extractor: ex.extractor,
    idle: (fn) => fn(),
    poolSize: 1,
    saveDelayMs: 5,
  })
  return { store, service, mem, calls: ex.calls, reads }
}
const ready = async (service: ReturnType<typeof createSearchService>) => {
  service.start()
  await service.whenReady()
}
const hits = (service: ReturnType<typeof createSearchService>, q: string) => {
  const p = parseQuery(q)
  return service
    .engine()!
    .search({ terms: p.terms, open: false })
    .hits.map((h) => h.path)
}

describe('search service', () => {
  it('gives a password-locked file no snippet and no suggestion until it is unlocked', async () => {
    const { service, store } = setup()
    await ready(service)
    expect(service.snippet(B, ['merge'])?.text).toContain('Merge sort')
    expect(service.suggestFor(B)).not.toBeNull()
    const lock = await hashFilePassword('tulip-42', { iterations: 1000 })
    store.getState().setFileLock(B, lock)
    expect(service.snippet(B, ['merge'])).toBeNull()
    expect(service.suggestFor(B)).toBeNull()
    store.getState().setFileUnlocked(B, true)
    expect(service.snippet(B, ['merge'])?.text).toContain('Merge sort')
    expect(service.suggestFor(B)).not.toBeNull()
    service.dispose()
  })

  it('indexes a fresh workspace and saves texts and the index', async () => {
    const { service, mem, calls } = setup()
    await ready(service)
    expect(calls).toHaveLength(3) // the PNG has no text kind
    expect(useSearchStore.getState()).toMatchObject({ phase: 'ready', docs: 4, restored: false })
    expect(useSearchStore.getState().firstIndexMs).not.toBeNull()
    expect(hits(service, 'priority queue')).toEqual([A])
    await vi.waitFor(() => expect(mem.search.has('sample')).toBe(true))
    expect(service.snippet(A, ['priority'])?.text).toContain('priority queue')
    service.dispose()
  })

  it('restores without extracting when the fingerprints match', async () => {
    const first = setup()
    await ready(first.service)
    await vi.waitFor(() => expect(first.mem.search.has('sample')).toBe(true))
    first.service.dispose()
    const second = setup({ cache: first.mem })
    await ready(second.service)
    expect(second.calls).toHaveLength(0)
    expect(useSearchStore.getState().restored).toBe(true)
    expect(hits(second.service, 'double helix')).toEqual([D])
    second.service.dispose()
  })

  it('extracts only the file that changed', async () => {
    const { service, store, calls } = setup()
    await ready(service)
    calls.length = 0
    store
      .getState()
      .setScan({ files: scanOf({ [B]: { size: 999 } }), scannedAt: T, durationMs: 1, truncated: false })
    await vi.waitFor(() => expect(calls).toEqual([TEXT[B]]))
    await service.whenReady()
    service.dispose()
  })

  it('reads unlinked files first', async () => {
    const { service, reads } = setup()
    await ready(service)
    expect(reads.slice(0, 2).sort()).toEqual([B, D].sort())
    expect(reads[2]).toBe(A)
    service.dispose()
  })

  it('writes text records in batches', async () => {
    const { service, mem } = setup()
    await ready(service)
    await vi.waitFor(() => expect(mem.texts.size).toBe(3))
    expect(mem.cache.putTexts).toHaveBeenCalledTimes(1)
    service.dispose()
  })

  it('does not retry a file that failed', async () => {
    const first = setup({ fail: new Set([D]) })
    await ready(first.service)
    expect(useSearchStore.getState().failed).toBe(1)
    await vi.waitFor(() =>
      expect([...first.mem.texts.values()].find((t) => t.path === D)?.status).toBe('failed'),
    )
    first.service.dispose()
    const second = setup({ cache: first.mem })
    await ready(second.service)
    expect(second.calls).toHaveLength(0)
    expect(second.service.suggestFor(D)).toMatchObject({ top: null, strength: 'none' })
    second.service.dispose()
  })

  it('follows a rename through the moved text record without extracting', async () => {
    const { service, store, mem, calls } = setup()
    await ready(service)
    await vi.waitFor(() => expect(mem.texts.size).toBe(3))
    calls.length = 0
    const renamed = 'Downloads/merge sort notes.md'
    mem.move('sample', B, renamed)
    const files = scanOf()
      .map((f) => (f.path === B ? { ...f, path: renamed, name: 'merge sort notes.md' } : f))
      .sort((a, b) => a.path.localeCompare(b.path))
    store.getState().setScan({ files, scannedAt: T, durationMs: 1, truncated: false })
    await vi.waitFor(() => expect(service.engine()!.text(renamed)).toBe(TEXT[B]))
    expect(calls).toHaveLength(0)
    expect(service.engine()!.has(B)).toBe(false)
    service.dispose()
  })

  it('re-indexes the concept names after a link and bumps rev', async () => {
    const { service, store } = setup()
    await ready(service)
    expect(hits(service, 'cell biology')).not.toContain(B)
    const rev = useSearchStore.getState().rev
    store.getState().linkFile(B, 'c_cell', 'related to')
    await vi.waitFor(() => expect(hits(service, 'cell biology')).toContain(B))
    expect(useSearchStore.getState().rev).toBeGreaterThan(rev)
    service.dispose()
  })

  it('drops results of a workspace that was switched away', async () => {
    let release!: () => void
    const hold = new Promise<void>((r) => (release = r))
    const { service, store, mem } = setup({ hold })
    service.start()
    await vi.waitFor(() => expect(useSearchStore.getState().phase).toBe('indexing'))
    store.setState({ source: { id: 'scale', kind: 'sample', name: 'Scale' } })
    release()
    await service.whenReady()
    await new Promise((r) => setTimeout(r, 20))
    expect([...mem.texts.values()].some((t) => t.ws === 'sample')).toBe(false)
    service.dispose()
  })

  it('pauses on a permission error and resumes with the next folder listing', async () => {
    const deny = new Set<FilePath>([B])
    const { store, service, reads } = setup({ deny })
    service.start()
    await vi.waitFor(() => expect(reads).toContain(B)) // unlinked first: B is read first and refused
    await new Promise((r) => setTimeout(r, 20))
    expect(useSearchStore.getState().phase).toBe('indexing') // paused, not finished
    expect(service.engine()!.meta(B)!.state).toBe('pending')
    deny.clear()
    store.getState().setScan({ files: scanOf(), scannedAt: T + 1, durationMs: 1, truncated: false })
    await service.whenReady()
    expect(service.engine()!.meta(B)!.state).toBe('text')
    expect(service.engine()!.meta(A)!.state).toBe('text')
    service.dispose()
  })

  it('suggests nothing for images and a concept for text', async () => {
    const { service } = setup()
    await ready(service)
    expect(service.suggestFor(C)).toBeNull()
    expect(service.suggestFor('nope.pdf')).toBeNull()
    expect(service.suggestFor(D)).not.toBe('pending')
    service.dispose()
  })
})
