import { describe, expect, it } from 'vitest'
import { clearFilters, freeText, parseQuery, removeFilter, setFilter, toggleFilter } from '@/lib/search/query'

const summary = (s: string) => {
  const p = parseQuery(s)
  return {
    filters: p.filters.map((f) => `${f.negated ? '-' : ''}${f.key}=${f.values.join('|')}`),
    terms: p.terms.map((t) => `${t.negated ? '-' : ''}${t.phrase ? `"${t.text}"` : t.text}`),
    hasText: p.hasText,
    open: p.open,
  }
}

describe('parseQuery', () => {
  it('reads phrases, tokens and words', () => {
    expect(summary('"priority queue" type:pdf')).toEqual({
      filters: ['type=pdf'],
      terms: ['"priority queue"'],
      hasText: true,
      open: false,
    })
    expect(summary('type:"pdf"').filters).toEqual(['type=pdf'])
    expect(summary('concept:"Shortest Paths",BFS -is:starred').filters).toEqual([
      'concept=Shortest Paths|BFS',
      '-is=starred',
    ])
    expect(summary('-"negative cycle" bellman').terms).toEqual(['-"negative cycle"', 'bellman'])
  })
  it('treats unknown keys as text and empty keys as nothing', () => {
    expect(summary('note:hello 10:30')).toMatchObject({ filters: [], terms: ['note:hello', '10:30'] })
    expect(summary('type:')).toMatchObject({ filters: [], terms: [], hasText: false })
  })
  it('knows when the last word is still being typed', () => {
    expect(summary('prio').open).toBe(true)
    expect(summary('prio ').open).toBe(false)
  })
  it('runs an unclosed quote to the end and is case-insensitive on keys', () => {
    expect(summary('"unterminated phrase').terms).toEqual(['"unterminated phrase"'])
    expect(summary('TYPE:PDF Kind:md').filters).toEqual(['type=PDF', 'type=md'])
    expect(summary('-')).toMatchObject({ filters: [], terms: ['-'] })
  })
  it('keeps spans so a chip removes exactly its token', () => {
    const q = 'queue type:pdf concept:"Shortest Paths"'
    const [type, concept] = parseQuery(q).filters
    expect(q.slice(type!.start, type!.end)).toBe('type:pdf')
    expect(q.slice(concept!.start, concept!.end)).toBe('concept:"Shortest Paths"')
  })
})

describe('editing helpers', () => {
  it('chains set and toggle exactly', () => {
    let q = 'priority queue'
    q = setFilter(q, 'type', ['pdf'])
    expect(q).toBe('priority queue type:pdf')
    q = setFilter(q, 'concept', ['Shortest Paths'])
    expect(q).toBe('priority queue type:pdf concept:"Shortest Paths"')
    q = toggleFilter(q, 'type', 'docx')
    expect(q).toBe('priority queue concept:"Shortest Paths" type:pdf,docx')
    q = toggleFilter(q, 'is', 'starred')
    q = toggleFilter(q, 'is', 'unlinked')
    q = toggleFilter(q, 'type', 'pdf')
    q = setFilter(q, 'concept', [])
    expect(q).toBe('priority queue is:starred is:unlinked type:docx')
  })
  it('removes one token', () => {
    const q = 'queue type:pdf is:starred'
    expect(removeFilter(q, parseQuery(q).filters[0]!)).toBe('queue is:starred')
  })
  it('clears filters and keeps the free text', () => {
    expect(clearFilters('"priority queue" type:pdf -concept:BFS heap')).toBe('"priority queue" heap')
    expect(freeText(parseQuery('-x "a b" type:pdf c'))).toBe('-x "a b" c')
  })
})
