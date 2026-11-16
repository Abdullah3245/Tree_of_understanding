import { describe, expect, it } from 'vitest'
import { conceptIndexFor } from '@/lib/search/conceptIndex'
import { runSearch, STARRED_BOOST } from '@/lib/search/run'
import { course, courseEngine } from '@/lib/search/testing'

describe('runSearch', async () => {
  const { index, files, view } = course()
  const engine = await courseEngine(index, files)
  const concepts = conceptIndexFor(view.conceptById, view.mapById)
  const ctx = { view, engine, concepts }

  it('groups concepts only for text without a non-map filter', () => {
    expect(runSearch('dijkstra', ctx).concepts[0]?.concept.name).toBe('Dijkstra')
    expect(runSearch('dij', ctx).concepts.map((c) => c.concept.name)).toContain('Dijkstra')
    expect(runSearch('dijkstra map:Algorithms', ctx).concepts.length).toBeGreaterThan(0)
    expect(runSearch('dijkstra map:Biology', ctx).concepts).toEqual([])
    expect(runSearch('dijkstra type:pdf', ctx).concepts).toEqual([])
    expect(runSearch('type:pdf', ctx).concepts).toEqual([])
  })

  it('ranks best first, then newest, then by path', () => {
    const r = runSearch('queue', ctx)
    for (let i = 1; i < r.files.length; i++) {
      const a = r.files[i - 1]!,
        b = r.files[i]!
      expect(a.score > b.score || (a.score === b.score && a.entry.modified >= b.entry.modified)).toBe(true)
    }
  })

  it('boosts starred files by 1.1', () => {
    const starred = view.files.find((f) => f.starred)!
    const term = starred.name.split(/[ ._—-]+/)[0]!
    const hit = runSearch(term, ctx).files.find((h) => h.entry.path === starred.path)!
    const raw = engine.search({ terms: [{ text: term, phrase: false, negated: false }], open: false })
    const base = raw.hits.find((h) => h.path === starred.path)!.score
    expect(hit.score).toBeCloseTo(base * STARRED_BOOST)
  })

  it('limits to the unlinked and recent scopes', () => {
    const unlinked = runSearch('', ctx, { scope: { kind: 'unlinked' } })
    expect(unlinked.total).toBe(10)
    expect(unlinked.files.every((h) => h.entry.conceptIds.length === 0)).toBe(true)
    const paths = [files[3]!.path, files[9]!.path]
    const recent = runSearch('', ctx, { scope: { kind: 'recent', paths } })
    expect(recent.files.map((h) => h.entry.path).sort()).toEqual([...paths].sort())
  })

  it('hides a private hit in Demo mode', () => {
    const q = 'stable sorting'
    const midterm = 'Algorithms/Practice/Midterm 1 — graded.pdf'
    expect(runSearch(q, ctx).files.map((h) => h.entry.path)).toContain(midterm)
    const demo = course({ demo: true }).view
    const r = runSearch(q, { view: demo, engine, concepts })
    expect(r.files.map((h) => h.entry.path)).not.toContain(midterm)
  })

  it('matches names while the index is not restored yet', () => {
    const r = runSearch('dijkstra', { view, engine: null, concepts })
    expect(r.files.length).toBeGreaterThan(0)
    expect(r.files.every((h) => h.entry.name.toLowerCase().includes('dijkstra'))).toBe(true)
  })

  it('sorts a filter-only query by date, newest first', () => {
    const r = runSearch('type:pdf', ctx)
    expect(r.mode).toBe('filter')
    expect(r.total).toBe(32)
    for (let i = 1; i < r.files.length; i++)
      expect(r.files[i - 1]!.entry.modified).toBeGreaterThanOrEqual(r.files[i]!.entry.modified)
  })
})
