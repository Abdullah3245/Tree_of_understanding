// src/lib/search/service.ts — orchestration (plan 40 §2.6): restore the saved index, reconcile it with the folder
// listing, extract text in workers, keep the linked-concept names current, save, and answer snippets and suggestions.
// One instance per app (`searchService`); tests build their own with fake dependencies.
import type { StoreApi } from 'zustand'
import { toFsError } from '@/lib/fs/provider'
import type { FilePath, TouIndex, WorkspaceFile, WorkspaceId } from '@/lib/model/types'
import type { SearchRecord, TextRecord } from '@/lib/persist/db'
import { record, startTimer } from '@/lib/perf/metrics'
import type { AppState } from '@/lib/store/types'
import { isFileContentLocked } from '@/lib/privacy/demo'
import { selectView } from '@/lib/store/view'
import { conceptIndexFor, type ConceptIndex } from '@/lib/search/conceptIndex'
import { SearchEngine, listingSignature, type DocState } from '@/lib/search/engine'
import type { Extractor } from '@/lib/search/extractClient'
import {
  EXTRACTOR_VERSION,
  MAX_BINARY_BYTES,
  MAX_PLAIN_BYTES,
  extractKindOf,
  type ExtractKind,
} from '@/lib/search/extractText'
import { runSliced } from '@/lib/search/slice'
import type { Snippet } from '@/lib/search/snippet'
import { INITIAL_SEARCH_STATUS, useSearchStore, type SearchStatus } from '@/lib/search/store'
import { SuggestionModel, buildConceptProfiles, type Suggestion } from '@/lib/search/suggest'

export const REV_INTERVAL_MS = 250
export const SAVE_DELAY_MS = 2000
export const TEXT_BATCH_SIZE = 25
export const TEXT_BATCH_MS = 500
export const READ_AHEAD_BYTES = 128 * 1024 * 1024

export interface SearchCache {
  getTexts(ws: WorkspaceId): Promise<TextRecord[]>
  getText(ws: WorkspaceId, path: FilePath): Promise<TextRecord | undefined>
  putTexts(records: TextRecord[]): Promise<void>
  deleteTexts(ws: WorkspaceId, paths: FilePath[]): Promise<void>
  getSearch(ws: WorkspaceId): Promise<SearchRecord | undefined>
  putSearch(rec: SearchRecord): Promise<void>
}
export interface SearchDeps {
  store: StoreApi<AppState>
  cache: SearchCache
  /** = (p) => workspace.provider().getFile(p): NOT workspace.getFile, whose Demo guard refuses private files (D27). */
  readFile(path: FilePath): Promise<File>
  extractor: Extractor | (() => Extractor)
  now?: () => number
  idle?: (fn: () => void) => void
  statusStore?: StoreApi<SearchStatus>
  poolSize?: number
  saveDelayMs?: number // default SAVE_DELAY_MS (tests shorten it)
}
export interface SearchService {
  /** Idempotent. Defers its work by one task, so the first paint is untouched. */
  start(): void
  engine(): SearchEngine | null
  conceptIndex(): ConceptIndex
  /** null while the file is password-locked: its words never reach the screen. */
  snippet(path: FilePath, terms: readonly string[], maxChars?: number): Snippet | null
  /** null = a kind without text (images) or a password-locked file; 'pending' = text not read yet. */
  suggestFor(path: FilePath): Suggestion | 'pending' | null
  /** Throws away cached texts and the saved index, extracts everything again. Resolves when ready. */
  reindex(): Promise<void>
  /** Resolves when the current workspace is fully indexed. */
  whenReady(): Promise<void>
  dispose(): void
}

const defaultIdle = (fn: () => void) => {
  const ric = (globalThis as { requestIdleCallback?: (cb: () => void, o: { timeout: number }) => void })
    .requestIdleCallback
  if (typeof ric === 'function') ric(fn, { timeout: 5000 })
  else setTimeout(fn, 200)
}
const textKind = (kind: ExtractKind) => kind === 'markdown' || kind === 'text'

/** Linked concept names per file, read from the INDEX (never the Demo-mode view, so Demo mode never re-indexes). */
export function conceptStrings(index: Pick<TouIndex, 'files' | 'concepts'>): Map<FilePath, string> {
  const name = new Map(index.concepts.map((c) => [c.id, c.name]))
  const out = new Map<FilePath, string>()
  for (const [path, rec] of Object.entries(index.files)) {
    const names = rec.links.map((l) => name.get(l.conceptId)).filter((n): n is string => !!n)
    if (names.length) out.set(path, names.join(' · '))
  }
  return out
}

interface Session {
  ws: WorkspaceId
  gen: number
  abort: AbortController
  engine: SearchEngine | null
  cachedTexts: Map<FilePath, TextRecord>
  queue: FilePath[]
  queued: Set<FilePath>
  inflight: number
  bytes: number
  done: number
  failed: number
  paused: boolean
  restored: boolean
  startedAt: number
  stopTimer: ((detail?: string) => number) | null
  pendingTexts: TextRecord[]
  conceptRetry: Set<FilePath>
  reconciling: Promise<void> | null
  reconcileAgain: boolean
}

export function createSearchService(deps: SearchDeps): SearchService {
  const { store, cache } = deps
  const now = deps.now ?? (() => performance.now())
  const idle = deps.idle ?? defaultIdle
  const status = deps.statusStore ?? useSearchStore
  const readAhead = 2 * (deps.poolSize ?? 3)
  let extractor: Extractor | null = typeof deps.extractor === 'function' ? null : deps.extractor
  const getExtractor = () => (extractor ??= (deps.extractor as () => Extractor)())

  let started = false
  let disposed = false
  let gen = 0
  let session: Session | null = null
  let unsubscribe: (() => void) | null = null
  let lastRev = 0
  let revTimer: ReturnType<typeof setTimeout> | undefined
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let textTimer: ReturnType<typeof setTimeout> | undefined
  let model: SuggestionModel | null = null
  const suggestions = new Map<FilePath, { size: number; modified: number; suggestion: Suggestion }>()
  const readyWaiters: Array<() => void> = []

  const set = (patch: Partial<SearchStatus>) => status.setState(patch)
  const live = (s: Session) => session === s && s.gen === gen && !disposed
  const state = () => store.getState()

  /* ── status ─────────────────────────────────────────────────────────── */
  function counts(s: Session): Partial<SearchStatus> {
    return {
      total: s.done + s.failed + s.queue.length + s.inflight,
      done: s.done,
      failed: s.failed,
      docs: s.engine?.size ?? 0,
      terms: s.engine?.termCount ?? 0,
    }
  }
  /** Results re-run at most every REV_INTERVAL_MS while indexing; `force` bumps at once. */
  function bumpRev(force = false): void {
    const s = session
    const fire = () => {
      revTimer = undefined
      lastRev = now()
      set({ rev: status.getState().rev + 1, ...(s ? counts(s) : {}) })
    }
    if (force) {
      clearTimeout(revTimer)
      return fire()
    }
    if (revTimer !== undefined) return
    const wait = REV_INTERVAL_MS - (now() - lastRev)
    if (wait <= 0) fire()
    else revTimer = setTimeout(fire, wait)
  }

  /* ── saving ─────────────────────────────────────────────────────────── */
  function flushTexts(s: Session): void {
    clearTimeout(textTimer)
    textTimer = undefined
    if (!s.pendingTexts.length) return
    const batch = s.pendingTexts.splice(0)
    void cache.putTexts(batch).catch(() => undefined)
  }
  function queueText(s: Session, rec: TextRecord): void {
    s.cachedTexts.set(rec.path, rec)
    s.pendingTexts.push(rec)
    if (s.pendingTexts.length >= TEXT_BATCH_SIZE) flushTexts(s)
    else textTimer ??= setTimeout(() => flushTexts(s), TEXT_BATCH_MS)
  }
  function scheduleSave(s: Session): void {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      idle(() => {
        if (!live(s) || !s.engine) return
        void cache
          .putSearch({
            id: s.ws,
            signature: listingSignature(state().scan.files, EXTRACTOR_VERSION),
            json: s.engine.export(),
            builtAt: Date.now(),
          })
          .catch(() => undefined)
      })
    }, deps.saveDelayMs ?? SAVE_DELAY_MS)
  }

  /* ── lifecycle ──────────────────────────────────────────────────────── */
  function stopSession(): void {
    if (session) {
      flushTexts(session)
      session.abort.abort()
    }
    clearTimeout(saveTimer)
    clearTimeout(revTimer)
    revTimer = undefined
    session = null
    model = null
    suggestions.clear()
  }

  async function begin(ws: WorkspaceId, fresh = false): Promise<void> {
    stopSession()
    const s: Session = {
      ws,
      gen: ++gen,
      abort: new AbortController(),
      engine: null,
      cachedTexts: new Map(),
      queue: [],
      queued: new Set(),
      inflight: 0,
      bytes: 0,
      done: 0,
      failed: 0,
      paused: false,
      restored: false,
      startedAt: now(),
      stopTimer: null,
      pendingTexts: [],
      conceptRetry: new Set(),
      reconciling: null,
      reconcileAgain: false,
    }
    session = s
    status.setState({ ...INITIAL_SEARCH_STATUS, phase: 'restoring', rev: status.getState().rev + 1 })
    mark('tou:search-start')
    try {
      const rec = fresh ? undefined : await cache.getSearch(ws).catch(() => undefined)
      if (!live(s)) return
      const restoredEngine = rec ? SearchEngine.import(rec.json) : null
      s.engine = restoredEngine ?? new SearchEngine()
      s.restored = !!restoredEngine
      if (!s.restored) s.stopTimer = startTimer('index:first')
      mark('tou:search-restored')
      set({ restored: s.restored, restoreMs: s.restored ? now() - s.startedAt : null })
      const texts = fresh ? [] : await cache.getTexts(ws).catch(() => [] as TextRecord[])
      if (!live(s)) return
      for (const t of texts) if (t.extractor === EXTRACTOR_VERSION) s.cachedTexts.set(t.path, t)
      s.engine.hydrate(texts.filter((t) => t.extractor === EXTRACTOR_VERSION && !t.status))
      bumpRev(true)
      await reconcile(s)
    } catch (e) {
      if (live(s)) set({ phase: 'error', error: e instanceof Error ? e.message : String(e) })
      for (const resolve of readyWaiters.splice(0)) resolve()
    }
  }

  /** Brings the engine in line with `scan.files`: removes, re-indexes changed files, enqueues text work. */
  function reconcile(s: Session): Promise<void> {
    if (s.reconciling) {
      s.reconcileAgain = true
      return s.reconciling
    }
    s.reconciling = (async () => {
      do {
        s.reconcileAgain = false
        await reconcileOnce(s)
      } while (s.reconcileAgain && live(s))
      s.reconciling = null
    })()
    return s.reconciling
  }
  async function reconcileOnce(s: Session): Promise<void> {
    const engine = s.engine
    if (!engine) return
    const { scan, index } = state()
    const concepts = conceptStrings(index)
    const gone = engine.paths().filter((p) => !scan.byPath.has(p))
    await runSliced(gone, (p) => engine.remove(p), 8, s.abort.signal)
    const work: WorkspaceFile[] = []
    for (const f of scan.files) {
      const meta = engine.meta(f.path)
      if (meta && meta.size === f.size && meta.modified === f.modified) {
        // restored mid-index, or the text record went missing: read it again
        if (meta.state === 'pending' || (meta.state === 'text' && engine.text(f.path) === undefined))
          enqueue(s, f.path)
        else if (meta.concepts !== (concepts.get(f.path) ?? '')) s.conceptRetry.add(f.path)
        continue
      }
      work.push(f)
    }
    await runSliced(
      work,
      (f) => {
        const kind = extractKindOf(f)
        const base = {
          path: f.path,
          size: f.size,
          modified: f.modified,
          concepts: concepts.get(f.path) ?? '',
        }
        if (!kind || (!textKind(kind) && f.size > MAX_BINARY_BYTES)) {
          engine.upsert({ ...base, state: 'none', text: '' })
          return
        }
        const rec = s.cachedTexts.get(f.path)
        if (
          rec &&
          rec.size === f.size &&
          rec.modified === f.modified &&
          rec.extractor === EXTRACTOR_VERSION
        ) {
          const docState: DocState = rec.status ?? 'text'
          engine.upsert({ ...base, state: docState, text: docState === 'text' ? rec.text : '' })
          return
        }
        engine.upsert({ ...base, state: 'pending', text: '' })
        enqueue(s, f.path)
      },
      8,
      s.abort.signal,
    )
    if (!live(s)) return
    applyConceptRetry(s)
    sortQueue(s)
    bumpRev(true)
    if (work.length || gone.length) scheduleSave(s)
    pump(s)
  }

  function enqueue(s: Session, path: FilePath): void {
    if (s.queued.has(path)) return
    s.queued.add(path)
    s.queue.push(path)
  }
  /** Unlinked files first (their suggestions appear soonest), then recently opened, then newest. */
  function sortQueue(s: Session): void {
    const { index, local, scan } = state()
    const recent = new Map(local.recent.map((r, i) => [r.path, i]))
    const rank = (p: FilePath) => (index.files[p]?.links.length ? 1 : 0)
    s.queue.sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (recent.get(a) ?? Infinity) - (recent.get(b) ?? Infinity) ||
        (scan.byPath.get(b)?.modified ?? 0) - (scan.byPath.get(a)?.modified ?? 0),
    )
  }

  function pump(s: Session): void {
    if (!live(s) || !s.engine) return
    if (state().connection !== 'connected' || s.paused) {
      if (s.queue.length || s.inflight) set({ phase: 'indexing', ...counts(s) })
      return
    }
    while (s.queue.length && s.inflight < readAhead && s.bytes < READ_AHEAD_BYTES) {
      const path = s.queue.shift()!
      s.queued.delete(path)
      s.inflight++
      void process(s, path).finally(() => {
        s.inflight--
        if (!live(s)) return
        pump(s)
      })
    }
    if (s.queue.length || s.inflight) {
      if (status.getState().phase !== 'indexing') set({ phase: 'indexing', ...counts(s) })
    } else finish(s)
  }

  function finish(s: Session): void {
    if (status.getState().phase === 'ready') return
    flushTexts(s)
    const elapsed = now() - s.startedAt
    const first = !s.restored && status.getState().firstIndexMs === null
    if (first) s.stopTimer?.(`${s.engine?.size ?? 0} files`)
    s.stopTimer = null
    set({
      phase: 'ready',
      ...counts(s),
      lastIndexMs: elapsed,
      ...(first ? { firstIndexMs: elapsed } : {}),
    })
    bumpRev(true)
    scheduleSave(s)
    for (const resolve of readyWaiters.splice(0)) resolve()
  }

  async function process(s: Session, path: FilePath): Promise<void> {
    const engine = s.engine!
    const file = state().scan.byPath.get(path)
    const kind = file && extractKindOf(file)
    if (!file || !kind) return
    const concepts = () => conceptStrings(state().index).get(path) ?? ''
    // A rename moves the text record (cache.moveText), so a valid record under the new path saves the extraction.
    const cached = await cache.getText(s.ws, path).catch(() => undefined)
    if (!live(s)) return
    if (
      cached &&
      cached.size === file.size &&
      cached.modified === file.modified &&
      cached.extractor === EXTRACTOR_VERSION
    ) {
      s.cachedTexts.set(path, cached)
      const docState: DocState = cached.status ?? 'text'
      engine.upsert({
        path,
        size: file.size,
        modified: file.modified,
        state: docState,
        concepts: concepts(),
        text: docState === 'text' ? cached.text : '',
      })
      s.done++
      dropSuggestion(path)
      bumpRev()
      scheduleSave(s)
      return
    }
    let data: ArrayBuffer
    try {
      const blob = await deps.readFile(path)
      data = await (textKind(kind) ? blob.slice(0, MAX_PLAIN_BYTES) : blob).arrayBuffer()
    } catch (e) {
      const error = toFsError(e)
      if (!live(s)) return
      if (error.code === 'permission' || error.code === 'folder-missing') {
        s.paused = true // resumes when the connection comes back
        enqueue(s, path)
      }
      // not-found / changed: the rescan that follows a rename or edit reconciles it
      return
    }
    if (!live(s)) return
    s.bytes += data.byteLength
    const size = data.byteLength
    const outcome = await getExtractor().extract(kind, data, s.abort.signal)
    s.bytes -= size
    if (!live(s)) return
    const current = state().scan.byPath.get(path)
    if (!current || current.size !== file.size || current.modified !== file.modified) return // changed meanwhile
    const docState: DocState = !outcome.ok ? 'failed' : outcome.text.trim() === '' ? 'empty' : 'text'
    const text = outcome.ok ? outcome.text : ''
    engine.upsert({
      path,
      size: file.size,
      modified: file.modified,
      state: docState,
      concepts: concepts(),
      text,
    })
    queueText(s, {
      ws: s.ws,
      path,
      size: file.size,
      modified: file.modified,
      extractor: EXTRACTOR_VERSION,
      text: docState === 'text' ? text : '',
      extractedAt: Date.now(),
      ...(docState === 'text' ? {} : { status: docState }),
    })
    if (docState === 'failed') s.failed++
    else s.done++
    dropSuggestion(path)
    bumpRev()
    scheduleSave(s)
  }

  /* ── index changes: links, concept renames ─────────────────────────── */
  function applyConceptRetry(s: Session): void {
    const engine = s.engine
    if (!engine || !s.conceptRetry.size) return
    const concepts = conceptStrings(state().index)
    for (const path of [...s.conceptRetry]) {
      if (!engine.has(path)) {
        s.conceptRetry.delete(path)
        continue
      }
      const want = concepts.get(path) ?? ''
      if (engine.meta(path)?.concepts === want || engine.setConcepts(path, want)) s.conceptRetry.delete(path)
    }
  }
  async function onConceptsChanged(s: Session): Promise<void> {
    const engine = s.engine
    if (!engine) return
    const concepts = conceptStrings(state().index)
    const changed = engine.paths().filter((p) => (engine.meta(p)?.concepts ?? '') !== (concepts.get(p) ?? ''))
    if (!changed.length) return
    await runSliced(
      changed,
      (p) => {
        if (!engine.setConcepts(p, concepts.get(p) ?? '')) s.conceptRetry.add(p)
      },
      8,
      s.abort.signal,
    )
    if (!live(s)) return
    bumpRev(true)
    scheduleSave(s)
  }
  function dropSuggestion(path: FilePath): void {
    suggestions.delete(path)
  }

  function subscribe(): void {
    unsubscribe = store.subscribe((next, prev) => {
      if (disposed) return
      if (next.source.id !== prev.source.id) {
        void begin(next.source.id)
        return
      }
      const s = session
      if (!s || !s.engine) return
      if (next.scan.files !== prev.scan.files) {
        // A fresh listing means the folder is readable again (a permission pause may not have changed `connection`).
        if (next.connection === 'connected') s.paused = false
        void reconcile(s)
      }
      if (next.index !== prev.index) {
        const a = next.index,
          b = prev.index
        if (a.files !== b.files || a.concepts !== b.concepts) void onConceptsChanged(s)
        if (a.concepts !== b.concepts || a.edges !== b.edges || a.maps !== b.maps || a.units !== b.units) {
          model = null
          suggestions.clear()
          bumpRev()
        }
      }
      if (next.connection !== prev.connection && next.connection === 'connected') {
        s.paused = false
        pump(s)
      }
    })
  }

  function mark(name: string): void {
    try {
      performance.mark(name)
    } catch {
      /* User Timing is optional */
    }
  }

  return {
    start() {
      if (started || disposed) return
      started = true
      subscribe()
      setTimeout(() => {
        if (!disposed && !session) void begin(state().source.id)
      }, 0)
    },
    engine: () => session?.engine ?? null,
    conceptIndex() {
      const view = selectView(state())
      return conceptIndexFor(view.conceptById, view.mapById)
    },
    snippet(path, terms, maxChars) {
      if (isFileContentLocked(state(), path)) return null
      return session?.engine?.snippet(path, terms, maxChars) ?? null
    },
    suggestFor(path) {
      const file = state().scan.byPath.get(path)
      if (!file || !extractKindOf(file) || isFileContentLocked(state(), path)) return null
      const engine = session?.engine
      if (!engine) return 'pending'
      const meta = engine.meta(path)
      if (!meta || meta.state === 'pending') return 'pending'
      if (meta.state !== 'text') return { top: null, strength: 'none', candidates: [], ms: 0 }
      const text = engine.text(path)
      if (text === undefined) return 'pending'
      const hit = suggestions.get(path)
      if (hit && hit.size === file.size && hit.modified === file.modified) return hit.suggestion
      model ??= new SuggestionModel(buildConceptProfiles(state().index))
      const suggestion = model.suggest(file.name, text)
      record('suggest:file', suggestion.ms, '', false)
      suggestions.set(path, { size: file.size, modified: file.modified, suggestion })
      return suggestion
    },
    async reindex() {
      const ws = state().source.id
      const paths = state().scan.files.map((f) => f.path)
      stopSession()
      await cache.deleteTexts(ws, paths).catch(() => undefined)
      const ready = this.whenReady()
      void begin(ws, true)
      await ready
    },
    whenReady() {
      if (session && status.getState().phase === 'ready') return Promise.resolve()
      return new Promise<void>((resolve) => readyWaiters.push(resolve))
    },
    dispose() {
      disposed = true
      stopSession()
      unsubscribe?.()
      extractor?.dispose()
    },
  }
}
