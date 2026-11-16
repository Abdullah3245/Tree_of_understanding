import { describe, expect, it } from 'vitest'
import { SearchEngine, listingSignature, type DocInput } from '@/lib/search/engine'
import { parseQuery } from '@/lib/search/query'

const doc = (path: string, text: string, extra: Partial<DocInput> = {}): DocInput => ({
  path,
  size: 100,
  modified: 1,
  state: text ? 'text' : 'none',
  concepts: '',
  text,
  ...extra,
})
const search = (engine: SearchEngine, q: string) => {
  const p = parseQuery(q)
  return engine.search({ terms: p.terms, open: p.open })
}
const paths = (engine: SearchEngine, q: string) => search(engine, q).hits.map((h) => h.path)

function sample(): SearchEngine {
  const e = new SearchEngine()
  e.upsert(doc('Algo/Dijkstra.pdf', 'A priority queue holds the frontier. Relax every edge once.'))
  e.upsert(doc('Algo/BFS notes.md', 'Breadth first search uses a FIFO queue. The priority is distance.'))
  e.upsert(doc('Bio/Cells.docx', 'The cell membrane and the mitochondria make energy.'))
  e.upsert(doc('Bio/Photo.png', ''))
  return e
}

describe('SearchEngine', () => {
  it('adds, replaces and removes documents', () => {
    const e = sample()
    expect(e.size).toBe(4)
    e.upsert(doc('Bio/Cells.docx', 'Ribosomes build proteins.'))
    expect(paths(e, 'mitochondria')).toEqual([])
    expect(paths(e, 'ribosomes')).toEqual(['Bio/Cells.docx'])
    e.remove('Bio/Cells.docx')
    expect(e.size).toBe(3)
    expect(paths(e, 'ribosomes')).toEqual([])
  })
  it('matches the last word as a prefix while typing', () => {
    const e = sample()
    expect(paths(e, 'mitoch')).toEqual(['Bio/Cells.docx'])
    expect(paths(e, 'priority que')[0]).toBe('Algo/Dijkstra.pdf')
  })
  it('falls back to fuzzy matching, then to any word', () => {
    const e = sample()
    const fuzzy = search(e, 'priorty queue ')
    expect(fuzzy.mode).toBe('fuzzy')
    expect(fuzzy.hits[0]!.path).toBe('Algo/Dijkstra.pdf')
    const relaxed = search(e, 'membrane zebra ')
    expect(relaxed.mode).toBe('relaxed')
    expect(relaxed.hits.map((h) => h.path)).toContain('Bio/Cells.docx')
  })
  it('handles negations and phrases', () => {
    const e = sample()
    expect(paths(e, 'queue -fifo ')).toEqual(['Algo/Dijkstra.pdf'])
    expect(paths(e, '-queue').sort()).toEqual(['Bio/Cells.docx', 'Bio/Photo.png'])
    expect(paths(e, '"priority queue"')).toEqual(['Algo/Dijkstra.pdf'])
    expect(paths(e, 'queue -"priority queue"')).toEqual(['Algo/BFS notes.md'])
  })
  it('searches a lone letter only when it is the whole query', () => {
    const e = sample()
    expect(paths(e, 'O(V + E)')).toEqual([])
    expect(paths(e, 'p').length).toBeGreaterThan(0)
  })
  it('finds a file by the name of a linked concept', () => {
    const e = sample()
    expect(paths(e, 'shortest ')).toEqual([])
    expect(e.setConcepts('Algo/BFS notes.md', 'Shortest Paths')).toBe(true)
    expect(paths(e, 'shortest ')).toEqual(['Algo/BFS notes.md'])
  })
  it('round-trips through export and import', () => {
    const e = sample()
    const copy = SearchEngine.import(e.export())!
    expect(copy.size).toBe(4)
    expect(paths(copy, 'priority queue')[0]).toBe(paths(e, 'priority queue')[0])
    const other = JSON.parse(e.export()) as { v: number }
    expect(SearchEngine.import(JSON.stringify({ ...other, v: 99 }))).toBeNull()
    expect(SearchEngine.import('not json')).toBeNull()
  })
  it('finds a pending file by its name', () => {
    const e = new SearchEngine()
    e.upsert(doc('Readings/Kruskal handout.pdf', '', { state: 'pending' }))
    expect(paths(e, 'kruskal')).toEqual(['Readings/Kruskal handout.pdf'])
  })
  it('signs a listing independently of order', () => {
    const a = [
      { path: 'a', size: 1, modified: 2 },
      { path: 'b', size: 3, modified: 4 },
    ]
    expect(listingSignature(a, 1)).toBe(listingSignature([...a].reverse(), 1))
    expect(listingSignature(a, 1)).not.toBe(listingSignature(a, 2))
  })
})
