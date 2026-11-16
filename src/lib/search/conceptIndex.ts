// src/lib/search/conceptIndex.ts — a small MiniSearch over concept names and descriptions (plan 40 §4.3), so "dij" or
// "shortest" finds the concept itself above its files. Built from the index, cached on the array identities.
import MiniSearch from 'minisearch'
import type { Concept, ConceptMap, Id } from '@/lib/model/types'
import { processTerm, tokenize } from '@/lib/search/tokenize'

interface ConceptDoc {
  id: Id
  name: string
  description: string
  map: string
}
export interface ConceptMatch {
  id: Id
  score: number
  terms: string[]
}
export interface ConceptIndex {
  readonly size: number
  /** `text` is the free text of a query. `mapIds` limits the answer to those maps. */
  search(text: string, opts?: { mapIds?: ReadonlySet<Id>; limit?: number }): ConceptMatch[]
}

export function buildConceptIndex(
  concepts: readonly Concept[],
  mapById: ReadonlyMap<Id, Pick<ConceptMap, 'name'>>,
): ConceptIndex {
  const mapOf = new Map(concepts.map((c) => [c.id, c.mapId]))
  const mini = new MiniSearch<ConceptDoc>({
    idField: 'id',
    fields: ['name', 'description', 'map'],
    storeFields: [],
    tokenize: (text) => tokenize(text),
    processTerm: (term) => processTerm(term),
    searchOptions: {
      boost: { name: 3, description: 1, map: 0.5 },
      prefix: true,
      fuzzy: (term) => (term.length >= 5 ? 0.2 : false),
      combineWith: 'AND',
    },
  })
  mini.addAll(
    concepts.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      map: mapById.get(c.mapId)?.name ?? '',
    })),
  )
  return {
    size: concepts.length,
    search(text, opts = {}) {
      if (!text.trim()) return []
      const { mapIds, limit = 6 } = opts
      const results = mini.search(text, {
        filter: mapIds && mapIds.size ? (r) => mapIds.has(mapOf.get(r.id as Id) ?? '') : undefined,
      })
      return results.slice(0, limit).map((r) => ({ id: r.id as Id, score: r.score, terms: r.terms }))
    },
  }
}

let cached: { concepts: unknown; maps: unknown; index: ConceptIndex } | null = null
/** Same concepts (array or the view's `conceptById`) and map lookup → the same index; rebuilt only when they change. */
export function conceptIndexFor(
  concepts: readonly Concept[] | ReadonlyMap<Id, Concept>,
  mapById: ReadonlyMap<Id, Pick<ConceptMap, 'name'>>,
): ConceptIndex {
  if (cached && cached.concepts === concepts && cached.maps === mapById) return cached.index
  const list = Array.isArray(concepts) ? concepts : [...(concepts as ReadonlyMap<Id, Concept>).values()]
  cached = { concepts, maps: mapById, index: buildConceptIndex(list, mapById) }
  return cached.index
}
