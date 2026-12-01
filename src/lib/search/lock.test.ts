// A password-locked file is found by its name, folder and linked concepts only: its words never match a query and never
// appear in a snippet until it is unlocked in this tab.
import { describe, expect, it } from 'vitest'
import { hashFilePassword } from '@/lib/privacy/passcode'
import { conceptIndexFor } from '@/lib/search/conceptIndex'
import { SearchEngine, type DocInput } from '@/lib/search/engine'
import { parseQuery } from '@/lib/search/query'
import { runSearch } from '@/lib/search/run'
import { course, courseEngine, courseFiles } from '@/lib/search/testing'
import { courseDataset } from '@/lib/sample/datasets/course'
import { buildView } from '@/lib/store/view'

const LECTURE = 'Algorithms/Lectures/Lecture 9 — Dijkstra.pdf'

const doc = (path: string, text: string, concepts = ''): DocInput => ({
  path,
  size: 100,
  modified: 1,
  state: 'text',
  concepts,
  text,
})
const search = (engine: SearchEngine, q: string, hideText?: ReadonlySet<string>) => {
  const p = parseQuery(q)
  return engine.search({ terms: p.terms, open: p.open, hideText }).hits
}

describe('SearchEngine hideText', () => {
  const engine = new SearchEngine()
  engine.upsert(doc('Algo/Secret plan.md', 'The mitochondria hold a priority queue.', 'Dijkstra'))
  engine.upsert(doc('Algo/Open notes.md', 'A priority queue is a heap.'))
  const hidden = new Set(['Algo/Secret plan.md'])

  it('never matches hidden text: words, prefixes, fuzzy, relaxed or phrases', () => {
    expect(search(engine, 'mitochondria').map((h) => h.path)).toEqual(['Algo/Secret plan.md'])
    expect(search(engine, 'mitochondria', hidden)).toEqual([])
    expect(search(engine, 'mitoch', hidden)).toEqual([])
    expect(search(engine, 'mitochondira ', hidden)).toEqual([]) // fuzzy
    expect(search(engine, 'mitochondria zebra ', hidden)).toEqual([]) // relaxed
    expect(search(engine, '"priority queue"', hidden).map((h) => h.path)).toEqual(['Algo/Open notes.md'])
  })

  it('still finds the file by name, folder and linked concept, without a text field', () => {
    for (const q of ['secret', 'algo secret', 'dijkstra']) {
      const hit = search(engine, q, hidden).find((h) => h.path === 'Algo/Secret plan.md')
      expect(hit, q).toBeDefined()
      expect(hit!.fields & 8).toBe(0) // IN_TEXT
    }
  })

  it('its hidden words cannot exclude it either (a negated word or phrase reveals nothing)', () => {
    expect(search(engine, 'secret -mitochondria').map((h) => h.path)).toEqual([])
    expect(search(engine, 'secret -mitochondria', hidden).map((h) => h.path)).toEqual(['Algo/Secret plan.md'])
    expect(search(engine, 'secret -"priority queue"', hidden).map((h) => h.path)).toEqual([
      'Algo/Secret plan.md',
    ])
  })
})

describe('runSearch with a locked file', async () => {
  const files = courseFiles()
  const base = courseDataset.buildIndex(files)
  const lock = await hashFilePassword('tulip-42', { iterations: 1000 })
  const index = { ...base, files: { ...base.files, [LECTURE]: { ...base.files[LECTURE]!, lock } } }
  const engine = await courseEngine(index, files)
  const ctx = (unlocked: ReadonlySet<string> = new Set()) => {
    const view = buildView({ index, files, demoMode: false, studentName: 'Jimmy Chen', unlocked })
    return { view, engine, concepts: conceptIndexFor(view.conceptById, view.mapById) }
  }

  it('the unlocked course finds Lecture 9 by its text', () => {
    const { view } = course()
    const free = { view, engine, concepts: conceptIndexFor(view.conceptById, view.mapById) }
    expect(runSearch('relaxation pushes', free).files.map((h) => h.entry.path)).toContain(LECTURE)
  })

  it('a locked file is not matched by words that only its text contains', () => {
    const paths = runSearch('relaxation pushes', ctx()).files.map((h) => h.entry.path)
    expect(paths).not.toContain(LECTURE)
    expect(runSearch('"stale entries are skipped"', ctx()).files).toEqual([])
  })

  it('its name, folder and concepts still find it, with no text terms to snippet', () => {
    const hit = runSearch('lecture 9', ctx()).files.find((h) => h.entry.path === LECTURE)!
    expect(hit.entry.locked).toBe(true)
    expect(hit.fields & 8).toBe(0)
    expect(runSearch('type:pdf', ctx()).files.map((h) => h.entry.path)).toContain(LECTURE)
  })

  it('unlocking it in this tab makes its text searchable again', () => {
    const unlocked = ctx(new Set([LECTURE]))
    expect(runSearch('relaxation pushes', unlocked).files.map((h) => h.entry.path)).toContain(LECTURE)
  })
})
