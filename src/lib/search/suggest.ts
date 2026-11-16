// src/lib/search/suggest.ts — concept suggestions for unlinked files (R10): TF-IDF cosine between a file's extracted text
// and one profile per concept (name, description, neighbouring context). Pure, on the device, no network.
import type { Concept, ConceptEdge, Id, TouIndex } from '@/lib/model/types'
import { topicTerms } from '@/lib/search/tokenize'

export const NAME_WEIGHT = 3
export const DESCRIPTION_WEIGHT = 1
export const CONTEXT_WEIGHT = 0.25
export const FILE_NAME_WEIGHT = 2 // the file's own name counts twice
export const SUGGEST_MAX_TERMS = 20_000 // topic terms read from one file
export const SUGGEST_MIN_SCORE = 0.25 // cosine below this → no suggestion
export const SUGGEST_MIN_MARGIN = 0.03 // the best concept must beat the second by this much
export const SUGGEST_MIN_EVIDENCE = 4 // evidence points: 2 per name term found in the file, 1 per description term
export const SUGGEST_MIN_NAME_COUNT = 2 // …or the whole concept name occurs at least this often
export const SUGGEST_STRONG_SCORE = 0.4 // "Suggested" needs this score and SUGGEST_STRONG_MARGIN; otherwise "Possible"
export const SUGGEST_STRONG_MARGIN = 0.1

export interface ConceptProfile {
  id: Id
  mapId: Id
  name: string
  description: string
  context: string // names of neighbouring concepts, the unit and the map
}
export interface SuggestionCandidate {
  conceptId: Id
  score: number // cosine, 0–1
  terms: string[] // up to 3 terms that contributed most
}
export interface Suggestion {
  /** Best concept when the evidence passes the thresholds, else null ("no clear match"). */
  top: SuggestionCandidate | null
  strength: 'strong' | 'possible' | 'none'
  /** The three best candidates regardless of thresholds (the concept picker lists them first). */
  candidates: SuggestionCandidate[]
  ms: number
}

/** One profile per concept: its own words, then its neighbourhood in the map. */
export function buildConceptProfiles(
  index: Pick<TouIndex, 'maps' | 'concepts' | 'edges' | 'units'>,
): ConceptProfile[] {
  const conceptById = new Map<Id, Concept>(index.concepts.map((c) => [c.id, c]))
  const mapName = new Map(index.maps.map((m) => [m.id, m.name]))
  const unitName = new Map(index.units.map((u) => [u.id, u.name]))
  const neighbours = new Map<Id, string[]>()
  const add = (a: Id, b: Id) => {
    const other = conceptById.get(b)
    if (!other || !conceptById.has(a)) return
    const list = neighbours.get(a)
    if (list) list.push(other.name)
    else neighbours.set(a, [other.name])
  }
  for (const e of index.edges as readonly ConceptEdge[]) {
    add(e.from, e.to)
    add(e.to, e.from)
  }
  return index.concepts.map((c) => ({
    id: c.id,
    mapId: c.mapId,
    name: c.name,
    description: c.description,
    context: [...(neighbours.get(c.id) ?? []), unitName.get(c.unitId ?? '') ?? '', mapName.get(c.mapId) ?? '']
      .filter(Boolean)
      .join(' · '),
  }))
}

interface ConceptVector {
  id: Id
  weights: Map<string, number> // L2-normalised
  nameTerms: string[]
  descriptionTerms: Set<string> // without the name terms
}

export class SuggestionModel {
  private idf = new Map<string, number>()
  private vectors: ConceptVector[] = []
  private postings = new Map<string, Array<[concept: number, weight: number]>>()

  constructor(profiles: readonly ConceptProfile[]) {
    const raw = profiles.map((p) => {
      const tf = new Map<string, number>()
      const bump = (text: string, weight: number) => {
        for (const t of topicTerms(text)) tf.set(t, (tf.get(t) ?? 0) + weight)
      }
      bump(p.name, NAME_WEIGHT)
      bump(p.description, DESCRIPTION_WEIGHT)
      bump(p.context, CONTEXT_WEIGHT)
      const nameTerms = [...new Set(topicTerms(p.name))]
      const descriptionTerms = new Set(topicTerms(p.description).filter((t) => !nameTerms.includes(t)))
      return { id: p.id, tf, nameTerms, descriptionTerms }
    })
    const df = new Map<string, number>()
    for (const r of raw) for (const t of r.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1)
    for (const [t, n] of df) this.idf.set(t, Math.log(1 + raw.length / n))
    this.vectors = raw.map((r) => {
      const weights = new Map<string, number>()
      let sum = 0
      for (const [t, f] of r.tf) {
        const w = Math.max(0.1, 1 + Math.log(f)) * this.idf.get(t)!
        weights.set(t, w)
        sum += w * w
      }
      const norm = Math.sqrt(sum) || 1
      for (const [t, w] of weights) weights.set(t, w / norm)
      return { id: r.id, weights, nameTerms: r.nameTerms, descriptionTerms: r.descriptionTerms }
    })
    this.vectors.forEach((v, i) => {
      for (const [t, w] of v.weights) {
        const list = this.postings.get(t)
        if (list) list.push([i, w])
        else this.postings.set(t, [[i, w]])
      }
    })
  }

  get conceptCount(): number {
    return this.vectors.length
  }

  suggest(fileName: string, text: string): Suggestion {
    const started = performance.now()
    const tf = new Map<string, number>()
    const fileTerms = topicTerms(text)
    const n = Math.min(fileTerms.length, SUGGEST_MAX_TERMS)
    for (let i = 0; i < n; i++) {
      const t = fileTerms[i]!
      if (this.idf.has(t)) tf.set(t, (tf.get(t) ?? 0) + 1)
    }
    for (const t of topicTerms(fileName.replace(/\.[^.]+$/, '')))
      if (this.idf.has(t)) tf.set(t, (tf.get(t) ?? 0) + FILE_NAME_WEIGHT)
    if (!tf.size) return { top: null, strength: 'none', candidates: [], ms: performance.now() - started }

    const fileWeights = new Map<string, number>()
    let sum = 0
    for (const [t, f] of tf) {
      const w = (1 + Math.log(f)) * this.idf.get(t)!
      fileWeights.set(t, w)
      sum += w * w
    }
    const norm = Math.sqrt(sum)
    const scores = new Float64Array(this.vectors.length)
    const parts: Array<Array<[string, number]>> = this.vectors.map(() => [])
    for (const [t, w] of fileWeights)
      for (const [concept, cw] of this.postings.get(t)!) {
        const part = (w / norm) * cw
        scores[concept]! += part
        parts[concept]!.push([t, part])
      }
    const order = [...scores.keys()].filter((i) => scores[i]! > 0).sort((a, b) => scores[b]! - scores[a]!)
    const candidates = order.slice(0, 3).map((i): SuggestionCandidate => ({
      conceptId: this.vectors[i]!.id,
      score: scores[i]!,
      terms: parts[i]!.sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([t]) => t),
    }))
    const best = order[0]
    let top: SuggestionCandidate | null = null
    let margin = 0
    if (best !== undefined) {
      const vector = this.vectors[best]!
      // evidence that the file is really about this concept, not just sharing a common word with its description
      let evidence = 0
      let nameCount = Infinity
      for (const t of vector.nameTerms) {
        const count = tf.get(t) ?? 0
        if (count > 0) evidence += 2
        nameCount = Math.min(nameCount, count)
      }
      for (const t of vector.descriptionTerms) if (tf.has(t)) evidence += 1
      const wholeName = vector.nameTerms.length > 0 && nameCount >= SUGGEST_MIN_NAME_COUNT
      margin = scores[best]! - (order[1] !== undefined ? scores[order[1]]! : 0)
      if (
        scores[best]! >= SUGGEST_MIN_SCORE &&
        margin >= SUGGEST_MIN_MARGIN &&
        (wholeName || evidence >= SUGGEST_MIN_EVIDENCE)
      )
        top = candidates[0]!
    }
    const strength = !top
      ? 'none'
      : top.score >= SUGGEST_STRONG_SCORE && margin >= SUGGEST_STRONG_MARGIN
        ? 'strong'
        : 'possible'
    return { top, strength, candidates, ms: performance.now() - started }
  }
}
