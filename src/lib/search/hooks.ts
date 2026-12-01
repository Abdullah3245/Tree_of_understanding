// src/lib/search/hooks.ts — the React surface of search (plan 40 §8). Queries run on the main thread on every keystroke
// (≤ 5 ms), through useDeferredValue so typing never waits for a render. No debounce.
import { useDeferredValue, useLayoutEffect, useMemo } from 'react'
import type { Concept, FileEntry, FilePath } from '@/lib/model/types'
import { getStats, record } from '@/lib/perf/metrics'
import { isFileContentLocked } from '@/lib/privacy/demo'
import { useAppStore } from '@/lib/store'
import { useView } from '@/lib/store/hooks'
import { conceptIndexFor } from '@/lib/search/conceptIndex'
import { conceptHref, fileHref } from '@/lib/search/href'
import { searchService } from '@/lib/search/instance'
import { runSearch, type SearchResults, type SearchScope } from '@/lib/search/run'
import { highlightRanges, type Range } from '@/lib/search/snippet'
import { useSearchStore, type SearchStatus } from '@/lib/search/store'
import type { Suggestion } from '@/lib/search/suggest'

/* ── latency (D16: plan 80's metrics are the only sink) ─────────────── */
let inputMark: { at: number; value: string | null } | null = null
/** Call from the search input's onChange. Pass the new value so only the results for it are timed. */
export function markSearchInput(value?: string): void {
  inputMark = { at: performance.now(), value: value ?? null }
}
export interface LatencyStats {
  count: number
  last: number
  p50: number
  p95: number
  max: number
}
export function getLatencyStats(): LatencyStats {
  const s = getStats('search:query')
  return s
    ? { count: s.count, last: s.last, p50: s.median, p95: s.p95, max: s.max }
    : { count: 0, last: 0, p50: 0, p95: 0, max: 0 }
}

const ALL: SearchScope = { kind: 'all' }
const scopeKey = (scope: SearchScope) =>
  scope.kind === 'recent' ? `recent:${scope.paths.join('\n')}` : scope.kind

export function useSearchStatus(): SearchStatus {
  return useSearchStore()
}

export function useSearch(
  input: string,
  opts: { scope?: SearchScope; limit?: number; conceptLimit?: number } = {},
): SearchResults & { indexing: boolean } {
  const deferred = useDeferredValue(input)
  const view = useView()
  const rev = useSearchStore((s) => s.rev)
  const phase = useSearchStore((s) => s.phase)
  const scope = opts.scope ?? ALL
  const key = scopeKey(scope)
  const { limit, conceptLimit } = opts
  const results = useMemo(
    () =>
      runSearch(
        deferred,
        {
          view,
          engine: searchService.engine(),
          concepts: conceptIndexFor(view.conceptById, view.mapById),
        },
        { scope, limit, conceptLimit },
      ),
    // `rev` re-runs the query when the index changes; `key` stands for the scope's contents.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deferred, view, rev, key, limit, conceptLimit],
  )
  useLayoutEffect(() => {
    const mark = inputMark
    if (!mark || (mark.value !== null && mark.value !== results.parsed.input)) return
    inputMark = null
    record('search:query', performance.now() - mark.at)
  }, [results])
  return useMemo(
    () => ({ ...results, indexing: phase === 'indexing' || phase === 'restoring' }),
    [results, phase],
  )
}

export interface QuickFindItem {
  id: string
  kind: 'concept' | 'file' | 'all'
  label: string
  sublabel: string
  ranges: Range[]
  href: string
  terms: string[]
  entry?: FileEntry
  concept?: Concept
}

/** Concepts first, then files, then "Show all {n} results" → /library/all?q=. */
export function useQuickFind(
  input: string,
  opts: { concepts?: number; files?: number } = {},
): { items: QuickFindItem[]; total: number; results: SearchResults & { indexing: boolean } } {
  const maxConcepts = opts.concepts ?? 4
  const maxFiles = opts.files ?? 6
  const view = useView()
  const results = useSearch(input, { conceptLimit: maxConcepts })
  const items = useMemo(() => {
    const out: QuickFindItem[] = []
    if (!input.trim()) return out
    for (const hit of results.concepts.slice(0, maxConcepts))
      out.push({
        id: `concept:${hit.concept.id}`,
        kind: 'concept',
        label: hit.concept.name,
        sublabel: `${hit.map.name} · Concept`,
        ranges: highlightRanges(hit.concept.name, hit.terms),
        href: conceptHref(hit.concept),
        terms: hit.terms,
        concept: hit.concept,
      })
    for (const hit of results.files.slice(0, maxFiles)) {
      const e = hit.entry
      const map = e.mapIds[0] ? view.mapById.get(e.mapIds[0]) : undefined
      const n = e.conceptIds.length
      out.push({
        id: `file:${e.path}`,
        kind: 'file',
        label: e.name,
        sublabel: n
          ? `${map?.name ?? 'Linked'} · ${n} ${n === 1 ? 'concept' : 'concepts'}`
          : 'Not linked yet',
        ranges: highlightRanges(e.name, hit.terms),
        href: fileHref(e, view),
        terms: hit.terms,
        entry: e,
      })
    }
    out.push({
      id: 'all',
      kind: 'all',
      label: `Show all ${results.total} results`,
      sublabel: '',
      ranges: [],
      href: `/library/all?q=${encodeURIComponent(input.trim())}`,
      terms: [],
    })
    return out
  }, [input, results, view, maxConcepts, maxFiles])
  return { items, total: results.total, results }
}

/** The concept suggestion of one unlinked file. 'none' = a kind without text (images). */
export function useSuggestion(path: FilePath): {
  status: 'pending' | 'ready' | 'none'
  suggestion: Suggestion | null
} {
  const rev = useSearchStore((s) => s.rev)
  // the model depends on concepts, edges, maps and units; the cached answer on the file's fingerprint
  const concepts = useAppStore((s) => s.index.concepts)
  const edges = useAppStore((s) => s.index.edges)
  const maps = useAppStore((s) => s.index.maps)
  const units = useAppStore((s) => s.index.units)
  const file = useAppStore((s) => s.scan.byPath.get(path))
  const locked = useAppStore((s) => isFileContentLocked(s, path)) // a locked file gets no suggestion
  return useMemo(() => {
    const result = searchService.suggestFor(path)
    if (result === null) return { status: 'none' as const, suggestion: null }
    if (result === 'pending') return { status: 'pending' as const, suggestion: null }
    return { status: 'ready' as const, suggestion: result }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, rev, concepts, edges, maps, units, file, locked])
}
