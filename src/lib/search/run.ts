// src/lib/search/run.ts — one query, start to finish, as a pure function (plan 40 §4.3): parse → full text → filters →
// scope → rank, plus the concepts group. Everything the UI shows for a query comes from here, so the palette, the Library
// and the Lab all agree.
import type { Concept, ConceptMap, FileEntry, FilePath, Id, WorkspaceView } from '@/lib/model/types'
import type { ConceptIndex } from '@/lib/search/conceptIndex'
import { IN_NAME, type MatchMode, type SearchEngine } from '@/lib/search/engine'
import { filterChips, matchesFilters, resolveFilters, type FilterChip } from '@/lib/search/filters'
import { parseQuery, type ParsedQuery } from '@/lib/search/query'
import { fold, terms as indexTerms } from '@/lib/search/tokenize'

export type SearchScope =
  { kind: 'all' } | { kind: 'unlinked' } | { kind: 'recent'; paths: readonly FilePath[] }
export interface FileHit {
  entry: FileEntry
  score: number
  terms: string[] // index terms that matched → highlights and snippets
  fields: number // IN_NAME | IN_FOLDER | IN_CONCEPTS | IN_TEXT
}
export interface ConceptHit {
  concept: Concept
  map: ConceptMap
  score: number
  terms: string[]
  fileCount: number
}
export interface SearchResults {
  parsed: ParsedQuery
  chips: FilterChip[]
  concepts: ConceptHit[]
  files: FileHit[]
  total: number
  mode: MatchMode | 'filter'
  engineMs: number
  totalMs: number
}
export interface SearchContext {
  view: WorkspaceView
  engine: SearchEngine | null
  concepts: ConceptIndex
}
export interface SearchOptions {
  scope?: SearchScope
  limit?: number
  conceptLimit?: number
  now?: number
}

export const STARRED_BOOST = 1.1
export const DEFAULT_LIMIT = 5000
export const DEFAULT_CONCEPT_LIMIT = 6

function inScope(entry: FileEntry, scope: SearchScope, recent: ReadonlySet<FilePath> | null): boolean {
  if (scope.kind === 'unlinked') return !entry.missing && entry.conceptIds.length === 0
  if (scope.kind === 'recent') return !!recent?.has(entry.path)
  return true
}
const byScoreThenNewest = (a: FileHit, b: FileHit) =>
  b.score - a.score ||
  b.entry.modified - a.entry.modified ||
  (a.entry.path < b.entry.path ? -1 : a.entry.path > b.entry.path ? 1 : 0)

/** Files whose contents are password-locked right now: searchable by name, folder and concepts only (memoised per view). */
const lockedCache = new WeakMap<WorkspaceView, ReadonlySet<FilePath>>()
export function lockedPaths(view: WorkspaceView): ReadonlySet<FilePath> {
  let set = lockedCache.get(view)
  if (!set) {
    set = new Set(view.files.filter((f) => f.locked).map((f) => f.path))
    lockedCache.set(view, set)
  }
  return set
}

/** Free text of the query as index terms (negated words left out), for the concepts group and the name fallback. */
function positiveText(parsed: ParsedQuery): string {
  return parsed.terms
    .filter((t) => !t.negated)
    .map((t) => t.text)
    .join(' ')
}

export function runSearch(input: string, ctx: SearchContext, opts: SearchOptions = {}): SearchResults {
  const started = performance.now()
  const { view, engine } = ctx
  const scope = opts.scope ?? { kind: 'all' }
  const limit = opts.limit ?? DEFAULT_LIMIT
  const now = opts.now ?? Date.now()
  const parsed = parseQuery(input)
  const resolved = resolveFilters(parsed, view, now)
  const chips = filterChips(parsed, resolved)
  const recent = scope.kind === 'recent' ? new Set(scope.paths) : null

  let files: FileHit[] = []
  let mode: SearchResults['mode'] = 'filter'
  let engineMs = 0
  const keep = (entry: FileEntry | undefined): entry is FileEntry =>
    !!entry && matchesFilters(entry, resolved) && inScope(entry, scope, recent)

  if (parsed.hasText && engine) {
    const result = engine.search({
      terms: parsed.terms.map(({ text, phrase, negated }) => ({ text, phrase, negated })),
      open: parsed.open,
      hideText: lockedPaths(view),
    })
    engineMs = result.ms
    mode = result.mode
    for (const hit of result.hits) {
      const entry = view.fileByPath.get(hit.path) // absent in Demo mode when private, or gone from the folder
      if (!keep(entry)) continue
      files.push({
        entry,
        score: hit.score * (entry.starred ? STARRED_BOOST : 1),
        terms: hit.terms,
        fields: hit.fields,
      })
    }
    files.sort(byScoreThenNewest)
  } else if (parsed.hasText) {
    // The index is not back from IndexedDB yet: match names only, so typing still answers at once.
    mode = 'strict'
    const words = indexTerms(positiveText(parsed))
    for (const entry of view.files) {
      if (!keep(entry)) continue
      const name = fold(entry.name)
      if (words.every((w) => name.includes(w))) files.push({ entry, score: 1, terms: words, fields: IN_NAME })
    }
    files.sort(byScoreThenNewest)
  } else {
    for (const entry of view.files) if (keep(entry)) files.push({ entry, score: 0, terms: [], fields: 0 })
    files.sort(byScoreThenNewest)
  }
  const total = files.length
  if (files.length > limit) files = files.slice(0, limit)

  // Concepts: only for a text query whose filters could not exclude a concept (map: and concept: narrow it, others hide it).
  let concepts: ConceptHit[] = []
  const conceptLimit = opts.conceptLimit ?? DEFAULT_CONCEPT_LIMIT
  const onlyMapFilters = parsed.filters.every((f) => f.key === 'map' || f.key === 'concept')
  if (parsed.hasText && onlyMapFilters && conceptLimit > 0) {
    const wantedMaps: ReadonlySet<Id> = resolved.want.mapIds
    for (const m of ctx.concepts.search(positiveText(parsed), {
      mapIds: wantedMaps,
      limit: conceptLimit * 2,
    })) {
      const concept = view.conceptById.get(m.id)
      const map = concept && view.mapById.get(concept.mapId)
      if (!concept || !map || resolved.not.mapIds.has(map.id)) continue
      concepts.push({
        concept,
        map,
        score: m.score,
        terms: m.terms,
        fileCount: view.fileCountByConcept.get(concept.id) ?? 0,
      })
      if (concepts.length === conceptLimit) break
    }
  }
  if (resolved.invalid.some((t) => !t.negated)) concepts = []

  return {
    parsed,
    chips,
    concepts,
    files,
    total,
    mode,
    engineMs,
    totalMs: performance.now() - started,
  }
}
