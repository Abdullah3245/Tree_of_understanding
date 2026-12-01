// src/lib/search/engine.ts — the full-text engine: one MiniSearch index over every file of the workspace plus the
// extracted texts (for phrases and snippets). Plain class with no browser API, so it runs in the index worker and in
// Vitest alike. It knows nothing about links, stars or Demo mode except the `concepts` string of each file.
import MiniSearch, { type AsPlainObject, type Options, type Query } from 'minisearch'
import { splitPath } from '@/lib/model/paths'
import type { FilePath } from '@/lib/model/types'
import { makeSnippet, type Snippet } from '@/lib/search/snippet'
import { INDEX_VERSION, processTerm, terms, tokenize } from '@/lib/search/tokenize'

export const FIELD_BOOST = { name: 3, concepts: 2, folder: 1, text: 1 } as const
export const MATCH_WEIGHTS = { prefix: 0.5, fuzzy: 0.3 } as const
export const PHRASE_BOOST = 1.5 // every word of a multi-word query next to each other, in the name or the text
export const PHRASE_CHECK_TOP = 200
export const MAX_HITS = 5000

/** text: has extracted text · empty: readable, no text (scanned PDF) · pending: text not extracted yet ·
 *  failed: could not be read · none: a kind without text (image, other). All but `text` are searchable by name. */
export type DocState = 'text' | 'empty' | 'pending' | 'failed' | 'none'
export interface DocInput {
  path: FilePath
  size: number
  modified: number
  state: DocState
  concepts: string // names of the linked concepts, joined with ' · '
  text: string // '' unless state === 'text'
}
export interface DocMeta {
  size: number
  modified: number
  state: DocState
  concepts: string
}
export interface EngineTerm {
  text: string
  phrase: boolean
  negated: boolean
}
export interface EngineQuery {
  terms: EngineTerm[]
  open: boolean // the last term is still being typed → prefix match at any length
  limit?: number
  /** Files whose TEXT must not match (password-locked): they are found by name, folder and linked concepts only. */
  hideText?: ReadonlySet<FilePath>
}
export type MatchMode = 'strict' | 'fuzzy' | 'relaxed'
export const IN_NAME = 1,
  IN_FOLDER = 2,
  IN_CONCEPTS = 4,
  IN_TEXT = 8
export interface EngineHit {
  path: FilePath
  score: number
  terms: string[] // index terms that matched in this file → highlighting
  fields: number // bit mask of IN_*
}
export interface EngineResult {
  hits: EngineHit[] // best first
  total: number
  mode: MatchMode
  ms: number
}

interface IndexDoc {
  path: string
  name: string
  folder: string
  concepts: string
  text: string
}
const FIELD_BIT: Record<string, number> = {
  name: IN_NAME,
  folder: IN_FOLDER,
  concepts: IN_CONCEPTS,
  text: IN_TEXT,
}
const identityTokenize = (s: string) => [s]
const identityTerm = (s: string) => s
const NO_TEXT_FIELDS = ['name', 'folder', 'concepts']
const MINI_OPTIONS: Options<IndexDoc> = {
  idField: 'path',
  fields: ['name', 'folder', 'concepts', 'text'],
  storeFields: [],
  tokenize: (text) => tokenize(text),
  processTerm: (term) => processTerm(term),
  searchOptions: { boost: { ...FIELD_BOOST }, weights: { ...MATCH_WEIGHTS }, maxFuzzy: 2 },
}
const fuzziness = (term: string): number | false => (term.length >= 8 ? 2 : term.length >= 5 ? 1 : false)
const leaf = (term: string, prefix: boolean, fuzzy: number | false): Query => ({
  queries: [term],
  prefix,
  fuzzy,
  tokenize: identityTokenize,
  processTerm: identityTerm,
})
const toIndexDoc = (d: DocInput): IndexDoc => {
  const { dir, base } = splitPath(d.path)
  return { path: d.path, name: base, folder: dir.replaceAll('/', ' '), concepts: d.concepts, text: d.text }
}
/** Index terms of name, concepts and text joined by single spaces, so `norm.includes(' priority queue ')` is a phrase test. */
const normalise = (path: FilePath, concepts: string, text: string) =>
  ` ${terms(splitPath(path).base).join(' ')} | ${terms(concepts).join(' ')} | ${terms(text).join(' ')} `

interface Plan {
  phrases: string[]
  notPhrases: string[]
  adjacent: string | null // unquoted words in a row, for the phrase boost
  adjacentOpen: boolean
  build(fuzzy: boolean, combine: 'AND' | 'OR'): Query | null
  words: number
  canFuzz: boolean
}

export class SearchEngine {
  private mini = new MiniSearch<IndexDoc>(MINI_OPTIONS)
  private docs = new Map<FilePath, DocMeta>()
  private texts = new Map<FilePath, string>()
  private norms = new Map<FilePath, string>()

  get size(): number {
    return this.docs.size
  }
  get termCount(): number {
    return this.mini.termCount
  }
  has(path: FilePath): boolean {
    return this.docs.has(path)
  }
  meta(path: FilePath): DocMeta | undefined {
    return this.docs.get(path)
  }
  paths(): FilePath[] {
    return [...this.docs.keys()]
  }
  text(path: FilePath): string | undefined {
    return this.texts.get(path)
  }
  /** True when the text of every `text` document is in memory (false right after `import` until `hydrate`). */
  get hydrated(): boolean {
    for (const [path, d] of this.docs) if (d.state === 'text' && !this.texts.has(path)) return false
    return true
  }

  /** Adds a file or replaces its previous version. */
  upsert(doc: DocInput): void {
    if (this.docs.has(doc.path)) this.mini.discard(doc.path)
    this.mini.add(toIndexDoc(doc))
    this.docs.set(doc.path, {
      size: doc.size,
      modified: doc.modified,
      state: doc.state,
      concepts: doc.concepts,
    })
    if (doc.state === 'text') this.texts.set(doc.path, doc.text)
    else this.texts.delete(doc.path)
    this.norms.set(doc.path, normalise(doc.path, doc.concepts, doc.text))
  }
  remove(path: FilePath): void {
    if (!this.docs.has(path)) return
    this.mini.discard(path)
    this.docs.delete(path)
    this.texts.delete(path)
    this.norms.delete(path)
  }
  /** Re-indexes one file with a new `concepts` string (after a link, an unlink or a concept rename). Needs its text in memory. */
  setConcepts(path: FilePath, concepts: string): boolean {
    const meta = this.docs.get(path)
    if (!meta || meta.concepts === concepts) return false
    if (meta.state === 'text' && !this.texts.has(path)) return false // not hydrated yet: the caller retries
    this.upsert({ path, ...meta, concepts, text: this.texts.get(path) ?? '' })
    return true
  }
  /** Gives a restored index its texts back (phrases and snippets need them). Texts of unknown or changed files are ignored. */
  hydrate(records: Iterable<{ path: FilePath; size: number; modified: number; text: string }>): void {
    for (const r of records) {
      const meta = this.docs.get(r.path)
      if (!meta || meta.state !== 'text' || meta.size !== r.size || meta.modified !== r.modified) continue
      this.texts.set(r.path, r.text)
      this.norms.set(r.path, normalise(r.path, meta.concepts, r.text))
    }
  }
  /** Name + concepts + text as index terms. A restored file whose text is not hydrated yet answers with name + concepts. */
  private isHydrated(path: FilePath): boolean {
    return this.docs.get(path)?.state !== 'text' || this.texts.has(path)
  }
  private norm(path: FilePath): string {
    let norm = this.norms.get(path)
    if (norm === undefined) {
      norm = normalise(path, this.docs.get(path)?.concepts ?? '', '')
      if (this.docs.get(path)?.state !== 'text') this.norms.set(path, norm)
    }
    return norm
  }

  private plan(q: EngineQuery): Plan {
    const positive: Array<(fuzzy: boolean) => Query> = []
    const negative: Query[] = []
    const phrases: string[] = []
    const notPhrases: string[] = []
    const row: string[] = []
    let rowBroken = false
    let canFuzz = false
    let words = 0
    q.terms.forEach((t, i) => {
      const last = q.open && i === q.terms.length - 1 && !t.phrase && !t.negated
      if (t.phrase || t.negated) {
        const list = terms(t.text)
        if (!list.length) return
        const all: Query = { combineWith: 'AND', queries: list.map((term) => leaf(term, false, false)) }
        if (t.negated && list.length === 1) negative.push(all)
        else if (t.negated) notPhrases.push(` ${list.join(' ')} `)
        else {
          positive.push(() => all)
          phrases.push(` ${list.join(' ')} `)
          rowBroken = true
        }
        return
      }
      const raws = tokenize(t.text)
      raws.forEach((raw, k) => {
        const typing = last && k === raws.length - 1
        const term = processTerm(raw)
        const bare = raw.replaceAll("'", '')
        // a single letter still being typed is only searched when it is the whole query ("p" → names starting with p)
        if (!term && !(typing && q.terms.length === 1 && raws.length === 1)) return
        if (term) row.push(term)
        else row.push(bare)
        words++
        if (term && fuzziness(term) !== false) canFuzz = true
        positive.push((fuzzy) => {
          const options: Query[] = []
          if (term) options.push(leaf(term, typing || term.length >= 2, fuzzy ? fuzziness(term) : false))
          // while typing, "paths" must still find "path…" and a single letter must find names
          if (typing && bare !== term) options.push(leaf(bare, true, false))
          return options.length === 1 ? options[0]! : { combineWith: 'OR', queries: options }
        })
      })
    })
    return {
      phrases,
      notPhrases,
      adjacent: !rowBroken && row.length >= 2 ? row.join(' ') : null,
      adjacentOpen: q.open,
      words,
      canFuzz,
      build(fuzzy, combine) {
        if (!positive.length && !negative.length) return null
        const wanted: Query = !positive.length
          ? MiniSearch.wildcard
          : positive.length === 1
            ? positive[0]!(fuzzy)
            : { combineWith: combine, queries: positive.map((p) => p(fuzzy)) }
        return negative.length ? { combineWith: 'AND_NOT', queries: [wanted, ...negative] } : wanted
      },
    }
  }

  search(q: EngineQuery): EngineResult {
    const started = performance.now()
    const plan = this.plan(q)
    const hidden = q.hideText?.size ? q.hideText : null
    const hides = (path: FilePath) => !!hidden?.has(path)
    // A file whose text is hidden is compared on name, folder and concepts only: its own words never decide a match.
    const normOf = (path: FilePath) =>
      hides(path) ? normalise(path, this.docs.get(path)?.concepts ?? '', '') : this.norm(path)
    const run = (fuzzy: boolean, combine: 'AND' | 'OR') => {
      const query = plan.build(fuzzy, combine)
      if (!query) return []
      let results = hidden
        ? [
            ...this.mini.search(query, { filter: (r) => !hidden.has(r.id as string) }),
            ...this.mini.search(query, { fields: NO_TEXT_FIELDS, filter: (r) => hidden.has(r.id as string) }),
          ].sort((a, b) => b.score - a.score)
        : this.mini.search(query)
      if (plan.phrases.length || plan.notPhrases.length)
        results = results.filter((r) => {
          const path = r.id as string
          if (!hides(path) && !this.isHydrated(path)) return true // text not back from IndexedDB yet: keep the hit
          const norm = normOf(path)
          return plan.phrases.every((p) => norm.includes(p)) && !plan.notPhrases.some((p) => norm.includes(p))
        })
      return results
    }
    let mode: MatchMode = 'strict'
    let results = run(false, 'AND')
    if (!results.length && plan.canFuzz) {
      results = run(true, 'AND')
      mode = 'fuzzy'
    }
    if (!results.length && plan.words > 1 && !plan.phrases.length) {
      results = run(true, 'OR')
      mode = 'relaxed'
    }
    if (plan.adjacent && results.length > 1) {
      const needle = plan.adjacentOpen ? ` ${plan.adjacent}` : ` ${plan.adjacent} `
      const top = Math.min(results.length, PHRASE_CHECK_TOP)
      let boosted = false
      for (let i = 0; i < top; i++) {
        const r = results[i]!
        if (normOf(r.id as string).includes(needle)) {
          r.score *= PHRASE_BOOST
          boosted = true
        }
      }
      if (boosted) results.sort((a, b) => b.score - a.score)
    }
    const limit = Math.min(q.limit ?? MAX_HITS, MAX_HITS)
    const hits: EngineHit[] = []
    for (let i = 0; i < results.length && i < limit; i++) {
      const r = results[i]!
      let fields = 0
      for (const term of r.terms) for (const f of r.match[term] ?? []) fields |= FIELD_BIT[f] ?? 0
      hits.push({ path: r.id as string, score: r.score, terms: r.terms, fields })
    }
    return { hits, total: results.length, mode, ms: performance.now() - started }
  }

  /** A passage of the file's text around the matched terms; null when the file has no text in memory. */
  snippet(path: FilePath, matched: readonly string[], maxChars?: number): Snippet | null {
    const text = this.texts.get(path)
    return text ? makeSnippet(text, matched, maxChars) : null
  }

  /** Serialised index + manifest (no texts: those live in the `texts` store). */
  export(): string {
    return JSON.stringify({
      v: INDEX_VERSION,
      mini: this.mini.toJSON(),
      docs: [...this.docs].map(([path, d]) => [path, d.size, d.modified, d.state, d.concepts]),
    })
  }
  /** null when the JSON is from another INDEX_VERSION or damaged → the caller rebuilds. */
  static import(json: string): SearchEngine | null {
    try {
      const data = JSON.parse(json) as {
        v: number
        mini: AsPlainObject
        docs: Array<[FilePath, number, number, DocState, string]>
      }
      if (data.v !== INDEX_VERSION || !Array.isArray(data.docs)) return null
      const engine = new SearchEngine()
      engine.mini = MiniSearch.loadJS(data.mini, MINI_OPTIONS)
      for (const [path, size, modified, state, concepts] of data.docs)
        engine.docs.set(path, { size, modified, state, concepts })
      return engine
    } catch {
      return null
    }
  }
}

/** Order-independent fingerprint of a file listing + the index and extractor versions (53-bit, hex). */
export function listingSignature(
  files: ReadonlyArray<{ path: FilePath; size: number; modified: number }>,
  extractorVersion: number,
): string {
  let h1 = 0xdeadbeef ^ files.length
  let h2 = 0x41c6ce57 ^ files.length
  const lines = files.map((f) => `${f.path}\t${f.size}\t${f.modified}`).sort()
  lines.push(`v${INDEX_VERSION}.${extractorVersion}`)
  for (const line of lines) {
    for (let i = 0; i < line.length; i++) {
      const c = line.charCodeAt(i)
      h1 = Math.imul(h1 ^ c, 2654435761)
      h2 = Math.imul(h2 ^ c, 1597334677)
    }
    h1 = Math.imul(h1 ^ 10, 2654435761)
    h2 = Math.imul(h2 ^ 10, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16)
}
