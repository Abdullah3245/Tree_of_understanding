import { describe, expect, it } from 'vitest'
import type { WorkspaceView } from '@/lib/model/types'
import { BFS_NOTE_PATH } from '@/lib/sample/datasets/course'
import {
  filterChips,
  matchesFilters,
  parseDateValue,
  relationOptions,
  resolveFilters,
} from '@/lib/search/filters'
import { parseQuery } from '@/lib/search/query'
import { ANCHOR, course } from '@/lib/search/testing'

const count = (q: string, view: WorkspaceView) => {
  const r = resolveFilters(parseQuery(q), view, ANCHOR)
  return view.files.filter((f) => matchesFilters(f, r)).length
}

describe('filters on the course sample', () => {
  const { view, index, files } = course()

  it('filters by kind', () => {
    expect(count('type:pdf', view)).toBe(32)
    expect(count('type:md', view)).toBe(17)
    expect(count('type:pdf,docx', view)).toBe(47)
    expect(count('type:pdf type:docx', view)).toBe(47)
    expect(count('kind:slides', view)).toBe(13)
    expect(count('type:image', view)).toBe(6)
  })
  it('filters by flags', () => {
    expect(count('is:unlinked', view)).toBe(10)
    expect(count('is:starred', view)).toBe(3)
    expect(count('is:multi', view)).toBe(5)
  })
  it('filters by map, concept and relationship', () => {
    expect(count('map:Algorithms', view)).toBe(24)
    expect(count('map:bio', view)).toBe(31)
    expect(count('concept:dij', view)).toBe(2)
    expect(count('concept:BFS,Dijkstra', view)).toBe(6)
    expect(count('rel:example', view)).toBe(23)
  })
  it('treats a typed hyphen as any dash in concept and map names', () => {
    const bellman = count('concept:"Bellman–Ford"', view)
    expect(bellman).toBeGreaterThan(0)
    expect(count('concept:"Bellman-Ford"', view)).toBe(bellman)
    expect(count('concept:bellman-ford', view)).toBe(bellman)
    expect(count('concept:"bellman‐ford"', view)).toBe(bellman) // U+2010 hyphen
    const hci = count('concept:"Human–Computer Interaction"', view)
    expect(count('concept:"Human-Computer Interaction"', view)).toBe(hci)
    for (const q of ['concept:"Bellman-Ford"', 'concept:"Human-Computer Interaction"'])
      expect(resolveFilters(parseQuery(q), view, ANCHOR).invalid).toEqual([])
  })
  it('marks a token that resolves to nothing as invalid and empties the result', () => {
    const parsed = parseQuery('map:Sorting')
    const resolved = resolveFilters(parsed, view, ANCHOR)
    expect(count('map:Sorting', view)).toBe(0)
    expect(filterChips(parsed, resolved)[0]).toMatchObject({ label: 'Map: Sorting', invalid: true })
  })
  it('holds concept, map and rel on the same link', () => {
    const linked = structuredClone(index)
    linked.files[BFS_NOTE_PATH]!.links.push({ conceptId: 'c_dijkstra', label: 'related to', createdAt: 'x' })
    const v2 = course({ index: linked }).view
    expect(count('concept:Dijkstra', v2)).toBe(3)
    expect(count('concept:Dijkstra rel:"related to"', v2)).toBe(1)
    expect(files.length).toBe(83)
  })
  it('parses every date form', () => {
    const now = new Date(2026, 10, 15, 12).getTime()
    const day = (y: number, m: number, d: number) => new Date(y, m - 1, d).getTime()
    expect(parseDateValue('today', now)).toEqual({ from: day(2026, 11, 15), to: Infinity })
    expect(parseDateValue('yesterday', now)).toEqual({ from: day(2026, 11, 14), to: day(2026, 11, 15) })
    expect(parseDateValue('week', now)!.from).toBe(now - 7 * 86_400_000)
    expect(parseDateValue('14d', now)!.from).toBe(now - 14 * 86_400_000)
    expect(parseDateValue('2026', now)).toEqual({ from: day(2026, 1, 1), to: day(2027, 1, 1) })
    expect(parseDateValue('2026-11', now)).toEqual({ from: day(2026, 11, 1), to: day(2026, 12, 1) })
    expect(parseDateValue('2026-11-03', now)).toEqual({ from: day(2026, 11, 3), to: day(2026, 11, 4) })
    expect(parseDateValue('>2026-11-01', now)).toEqual({ from: day(2026, 11, 1), to: Infinity })
    expect(parseDateValue('<2026-11-10', now)).toEqual({ from: -Infinity, to: day(2026, 11, 10) })
    expect(parseDateValue('2026-11-01..2026-11-10', now)).toEqual({
      from: day(2026, 11, 1),
      to: day(2026, 11, 11),
    })
    expect(parseDateValue('soon', now)).toBeNull()
  })
  it('hides private files in Demo mode', () => {
    const demo = course({ demo: true }).view
    expect(view.files.length).toBe(83)
    expect(demo.files.length).toBe(80)
    expect(count('is:private', demo)).toBe(0)
  })
  it('offers the six standard labels first', () => {
    expect(relationOptions(view).slice(0, 6)).toEqual([
      'related to',
      'part of',
      'requires',
      'example of',
      'similar to',
      'used for',
    ])
  })
})
