import { buildGraph } from '@/lib/graph/focus'
import type { Concept, ConceptEdge } from '@/lib/model/types'
import { badgeDelays, expandDelays, hopDistances, rippleDelays } from '@/features/map/motionPlan'

const concept = (id: string) => ({ id }) as Concept
const edge = (id: string, from: string, to: string) => ({ id, from, to }) as ConceptEdge

// a — b — c — d — e, plus an island f
const graph = buildGraph(
  ['a', 'b', 'c', 'd', 'e', 'f'].map(concept),
  [edge('1', 'a', 'b'), edge('2', 'c', 'b'), edge('3', 'c', 'd'), edge('4', 'd', 'e')],
  { parentOf: new Map(), childrenOf: new Map(), roots: [] } as never,
)

describe('map motion plan (plan 60 §3)', () => {
  it('measures undirected hop distances and leaves islands out', () => {
    const d = hopDistances(graph, 'b')
    expect(Object.fromEntries(d)).toEqual({ b: 0, a: 1, c: 1, d: 2, e: 3 })
    expect(hopDistances(graph, 'zz').size).toBe(0)
  })

  it('ripples lit concepts outwards 40 ms per hop, capped at 120 ms, the selection itself at once', () => {
    const lit = new Set(['a', 'b', 'c', 'd', 'e'])
    expect(Object.fromEntries(rippleDelays(graph, 'a', lit))).toEqual({ b: 40, c: 80, d: 120, e: 120 })
    expect(rippleDelays(graph, 'a', new Set(['a', 'b'])).has('c')).toBe(false)
  })

  it('pops link-mode badges in left to right, 20 ms apart, capped at 200 ms', () => {
    const items = Array.from({ length: 14 }, (_, i) => ({ key: `n${i}`, x: 1000 - i * 10 }))
    const d = badgeDelays(items)
    expect(d.get('n13')).toBe(0) // left-most first
    expect(d.get('n12')).toBe(20)
    expect(d.get('n0')).toBe(200)
  })

  it('staggers released cluster members 12 ms apart, capped at 180 ms', () => {
    const d = expandDelays(Array.from({ length: 20 }, (_, i) => `c${i}`))
    expect(d.get('c0')).toBe(0)
    expect(d.get('c3')).toBe(36)
    expect(d.get('c19')).toBe(180)
  })
})
