// R6: "the highlighted set must match a graph search written as a unit test".
// referenceSearch() below is that search. It shares no code with focus.ts: distances come from Floyd–Warshall on a
// matrix, and the path to the root is re-derived from the raw edge list.
import { buildGraph, focusSet, FOCUS_DEPTHS, type FocusDepth } from '@/lib/graph/focus'
import { buildHierarchy, pathToRoot, subtree } from '@/lib/graph/hierarchy'
import type { Concept, ConceptEdge, Id } from '@/lib/model/types'
import { M_FIFTY, M_SCALE, scaleDataset } from '@/lib/sample/datasets/scale'
import { M_ALGORITHMS, buildStarterMaps } from '@/lib/sample/starter'

/** Builds the reference search for one map: all-pairs distances once, then one lookup per (selection, depth). */
function referenceSearch(concepts: readonly Concept[], edges: readonly ConceptEdge[]) {
  const ids = concepts.map((c) => c.id)
  const n = ids.length
  const at = new Map(ids.map((id, i) => [id, i]))
  const dist: number[][] = ids.map((_, i) => ids.map((__, j) => (i === j ? 0 : Infinity)))
  for (const e of edges) {
    const i = at.get(e.from),
      j = at.get(e.to)
    if (i === undefined || j === undefined || i === j) continue
    dist[i]![j] = 1
    dist[j]![i] = 1
  }
  for (let k = 0; k < n; k++)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++)
        if (dist[i]![k]! + dist[k]![j]! < dist[i]![j]!) dist[i]![j] = dist[i]![k]! + dist[k]![j]!
  // parent = `from` of the first incoming edge that does not close a loop (brief §5b)
  const parent = new Map<Id, Id>()
  const isAncestor = (maybeAncestor: Id, of: Id) => {
    for (let a: Id | undefined = of, guard = 0; a !== undefined && guard <= n; a = parent.get(a), guard++)
      if (a === maybeAncestor) return true
    return false
  }
  for (const e of edges) {
    if (!at.has(e.from) || !at.has(e.to) || parent.has(e.to)) continue
    if (!isAncestor(e.to, e.from)) parent.set(e.to, e.from)
  }
  return (selected: Id, depth: FocusDepth): { nodes: Set<Id>; edges: Set<Id>; path: Id[] } => {
    const path: Id[] = []
    for (let a: Id | undefined = selected; a !== undefined; a = parent.get(a)) path.push(a)
    const s = at.get(selected)!
    const nodes = new Set<Id>([
      ...path,
      ...ids.filter(
        (_, j) => dist[s]![j]! <= (depth === 'all' ? Infinity : depth) && dist[s]![j]! < Infinity,
      ),
    ])
    const bright = new Set(edges.filter((e) => nodes.has(e.from) && nodes.has(e.to)).map((e) => e.id))
    return { nodes, edges: bright, path }
  }
}

const sorted = (s: Iterable<Id>) => [...s].sort()
const starter = buildStarterMaps()
const algorithms = {
  concepts: starter.concepts.filter((c) => c.mapId === M_ALGORITHMS),
  edges: starter.edges.filter((e) => e.mapId === M_ALGORITHMS),
}
const scaleIndex = scaleDataset.buildIndex([])
const fifty = {
  concepts: scaleIndex.concepts.filter((c) => c.mapId === M_FIFTY),
  edges: scaleIndex.edges.filter((e) => e.mapId === M_FIFTY),
}
const scale = {
  concepts: scaleIndex.concepts.filter((c) => c.mapId === M_SCALE),
  edges: scaleIndex.edges.filter((e) => e.mapId === M_SCALE),
}
const graphOf = (m: { concepts: Concept[]; edges: ConceptEdge[] }) =>
  buildGraph(m.concepts, m.edges, buildHierarchy(m.concepts, m.edges))

function expectMatchesReference(m: { concepts: Concept[]; edges: ConceptEdge[] }) {
  const graph = graphOf(m)
  const reference = referenceSearch(m.concepts, m.edges)
  for (const c of m.concepts)
    for (const depth of FOCUS_DEPTHS) {
      const got = focusSet(graph, c.id, depth)
      const want = reference(c.id, depth)
      expect(sorted(got.nodes), `${c.id} depth ${depth}: concepts`).toEqual(sorted(want.nodes))
      expect(sorted(got.edges), `${c.id} depth ${depth}: edges`).toEqual(sorted(want.edges))
      expect(got.path, `${c.id}: path to root`).toEqual(want.path)
      // the trail is exactly the parent → child edges along the path
      expect(got.trail.size).toBe(want.path.length - 1)
      for (const id of got.trail) expect(got.edges.has(id)).toBe(true)
    }
}

describe('focusSet', () => {
  it('BFS at 1 hop: itself, its root path and its neighbours (the Jimmy flow)', () => {
    const f = focusSet(graphOf(algorithms), 'c_bfs', 1)
    expect(sorted(f.nodes)).toEqual(['c_bfs', 'c_graph', 'c_shortest'])
    expect(sorted(f.edges)).toEqual(['e_alg_1', 'e_alg_3'])
    expect(f.path).toEqual(['c_bfs', 'c_graph'])
    expect(sorted(f.trail)).toEqual(['e_alg_1'])
  })
  it('Dijkstra at 1 hop keeps the whole path to Graph Theory plus Greedy', () => {
    const f = focusSet(graphOf(algorithms), 'c_dijkstra', 1)
    expect(sorted(f.nodes)).toEqual(['c_bfs', 'c_dijkstra', 'c_graph', 'c_greedy', 'c_shortest'])
    expect(f.path).toEqual(['c_dijkstra', 'c_shortest', 'c_bfs', 'c_graph'])
    expect(sorted(f.trail)).toEqual(['e_alg_1', 'e_alg_3', 'e_alg_5'])
  })
  it('2 hops widens the set, whole map keeps everything connected, a lone concept keeps only itself', () => {
    const g = graphOf(algorithms)
    expect(sorted(focusSet(g, 'c_bfs', 2).nodes)).toEqual(
      ['c_bellman', 'c_bfs', 'c_dfs', 'c_dijkstra', 'c_graph', 'c_shortest'].sort(),
    )
    expect(focusSet(g, 'c_bfs', 'all').nodes.size).toBe(7) // every concept but Sorting, which has no connection
    expect(focusSet(g, 'c_bfs', 'all').nodes.has('c_sorting')).toBe(false)
    expect(focusSet(g, 'c_bfs', 'all').edges.size).toBe(6)
    expect(sorted(focusSet(g, 'c_sorting', 'all').nodes)).toEqual(['c_sorting'])
    expect(sorted(focusSet(g, 'c_sorting', 2).nodes)).toEqual(['c_sorting'])
    expect(focusSet(g, 'c_sorting', 2).edges.size).toBe(0)
  })
  it('an unknown selection fades nothing', () => {
    const f = focusSet(graphOf(algorithms), 'c_missing', 1)
    expect(f.nodes.size).toBe(8)
    expect(f.path).toEqual([])
  })
  it('matches the reference search for every concept and depth: starter Algorithms map', () => {
    expectMatchesReference(algorithms)
  })
  it('matches the reference search for every concept and depth: 50 concepts / 80 edges (R6 fixture)', () => {
    expect(fifty.concepts).toHaveLength(50)
    expect(fifty.edges).toHaveLength(80)
    expectMatchesReference(fifty)
  })
  it('matches the reference search on the 150-concept scale map', () => {
    expectMatchesReference(scale)
  })
  it('matches the reference search on 40 random graphs with cycles and isolated concepts', () => {
    let seed = 20261115
    const rnd = (n: number) => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed % n
    }
    for (let g = 0; g < 40; g++) {
      const n = 2 + rnd(28)
      const concepts: Concept[] = Array.from({ length: n }, (_, i) => ({
        id: `c${i}`,
        mapId: 'm',
        name: `C${i}`,
        description: '',
        x: 0,
        y: 0,
      }))
      const edges: ConceptEdge[] = []
      const used = new Set<string>()
      for (let k = rnd(n * 2); k > 0; k--) {
        const a = rnd(n),
          b = rnd(n)
        const key = a < b ? `${a}|${b}` : `${b}|${a}`
        if (a === b || used.has(key)) continue
        used.add(key)
        edges.push({ id: `e${edges.length}`, mapId: 'm', from: `c${a}`, to: `c${b}`, label: 'related to' })
      }
      expectMatchesReference({ concepts, edges })
    }
  })
  it('is far inside the 100 ms budget: all 150 selection × depth combinations of the 50-concept map', () => {
    const graph = graphOf(fifty)
    const t0 = performance.now()
    for (const c of fifty.concepts) for (const depth of FOCUS_DEPTHS) focusSet(graph, c.id, depth)
    expect(performance.now() - t0).toBeLessThan(50)
  })
})

describe('hierarchy helpers', () => {
  const h = buildHierarchy(algorithms.concepts, algorithms.edges)
  it('parent = from of the first incoming edge; roots keep document order', () => {
    expect(h.parentOf.get('c_dijkstra')).toBe('c_shortest') // e_alg_5 comes before e_alg_6 (Greedy → Dijkstra)
    expect(h.roots).toEqual(['c_graph', 'c_sorting', 'c_greedy'])
    expect(h.depthOf.get('c_dijkstra')).toBe(3)
  })
  it('never follows an edge that would close a loop', () => {
    const cs: Concept[] = ['a', 'b', 'c'].map((id) => ({
      id,
      mapId: 'm',
      name: id,
      description: '',
      x: 0,
      y: 0,
    }))
    const es: ConceptEdge[] = [
      { id: 'e1', mapId: 'm', from: 'a', to: 'b', label: 'x' },
      { id: 'e2', mapId: 'm', from: 'b', to: 'c', label: 'x' },
      { id: 'e3', mapId: 'm', from: 'c', to: 'a', label: 'x' },
    ]
    const loop = buildHierarchy(cs, es)
    expect(loop.roots).toEqual(['a'])
    expect(pathToRoot(loop, 'c')).toEqual(['c', 'b', 'a'])
  })
  it('pathToRoot and subtree', () => {
    expect(pathToRoot(h, 'c_bellman')).toEqual(['c_bellman', 'c_shortest', 'c_bfs', 'c_graph'])
    expect(pathToRoot(h, 'nope')).toEqual([])
    expect(subtree(h, 'c_bfs')).toEqual(['c_bfs', 'c_shortest', 'c_bellman', 'c_dijkstra'])
  })
})
