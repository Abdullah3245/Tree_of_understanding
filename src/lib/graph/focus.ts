// src/lib/graph/focus.ts — focus and fade (R6): which concepts and edges stay bright when a concept is selected.
// Bright concepts = the path from the selection up to its root  ∪  every concept within `depth` hops (edges count in
// both directions). Bright edges = edges with both ends bright. depth 'all' = no hop limit: everything connected to the
// selection stays bright, so only concepts in separate islands fade. An unknown selection fades nothing.
import { pathToRoot } from '@/lib/graph/hierarchy'
import type { Concept, ConceptEdge, Hierarchy, Id } from '@/lib/model/types'

export type FocusDepth = 1 | 2 | 'all'
export const FOCUS_DEPTHS: readonly FocusDepth[] = [1, 2, 'all']

export interface MapGraph {
  ids: readonly Id[]
  edges: readonly ConceptEdge[]
  /** Undirected neighbours, in edge order, without duplicates. */
  neighbours: ReadonlyMap<Id, readonly Id[]>
  hierarchy: Hierarchy
}

export interface FocusResult {
  /** Bright concepts. */
  nodes: ReadonlySet<Id>
  /** Bright edges (both ends bright). */
  edges: ReadonlySet<Id>
  /** Edges on the path to the root: drawn as the accent trail. Always a subset of `edges`. */
  trail: ReadonlySet<Id>
  /** [selected, parent, …, root]. */
  path: readonly Id[]
}

export function buildGraph(
  concepts: readonly Concept[],
  edges: readonly ConceptEdge[],
  hierarchy: Hierarchy,
): MapGraph {
  const neighbours = new Map<Id, Id[]>(concepts.map((c) => [c.id, []]))
  const live: ConceptEdge[] = []
  for (const e of edges) {
    const a = neighbours.get(e.from),
      b = neighbours.get(e.to)
    if (!a || !b || e.from === e.to) continue
    live.push(e)
    if (!a.includes(e.to)) a.push(e.to)
    if (!b.includes(e.from)) b.push(e.from)
  }
  return { ids: concepts.map((c) => c.id), edges: live, neighbours, hierarchy }
}

export function focusSet(graph: MapGraph, selectedId: Id, depth: FocusDepth): FocusResult {
  const path = pathToRoot(graph.hierarchy, selectedId)
  const nodes = new Set<Id>()
  if (!graph.neighbours.has(selectedId)) {
    for (const id of graph.ids) nodes.add(id)
  } else {
    for (const id of path) nodes.add(id)
    const limit = depth === 'all' ? Infinity : depth
    let frontier: Id[] = [selectedId]
    const seen = new Set<Id>(frontier)
    for (let hop = 0; hop < limit && frontier.length > 0; hop++) {
      const next: Id[] = []
      for (const id of frontier)
        for (const n of graph.neighbours.get(id) ?? [])
          if (!seen.has(n)) {
            seen.add(n)
            next.push(n)
          }
      frontier = next
    }
    for (const id of seen) nodes.add(id)
  }
  const onPath = new Map<Id, Id>() // child → parent along the path
  for (let i = 0; i + 1 < path.length; i++) onPath.set(path[i]!, path[i + 1]!)
  const edges = new Set<Id>()
  const trail = new Set<Id>()
  for (const e of graph.edges) {
    if (!nodes.has(e.from) || !nodes.has(e.to)) continue
    edges.add(e.id)
    if (onPath.get(e.to) === e.from) trail.add(e.id)
  }
  return { nodes, edges, trail, path }
}
