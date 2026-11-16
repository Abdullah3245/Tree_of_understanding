// e2e/support/graph.ts — the graph search the highlighted set is compared with (R6), written independently of the app:
// bright = the selected concept + every concept within `depth` hops (edges taken in both directions)
//          + the chain of parents from the selected concept up to its root.
// depth 'all' = no hop limit (plan 30 §8): everything connected to the selection; concepts on separate islands fade.
// A concept's parent is the `from` of its first incoming edge (edge order of the index) that does not create a cycle.
import type { StoredIndex } from './idb'

export type Depth = 1 | 2 | 'all'

export function parentsOf(index: StoredIndex, mapId: string): Map<string, string | null> {
  const ids = index.concepts.filter((c) => c.mapId === mapId).map((c) => c.id)
  const parent = new Map<string, string | null>(ids.map((id) => [id, null]))
  const reaches = (from: string, target: string): boolean => {
    for (let at: string | null = from; at; at = parent.get(at) ?? null) if (at === target) return true
    return false
  }
  for (const edge of index.edges.filter((e) => e.mapId === mapId))
    if (parent.get(edge.to) === null && edge.from !== edge.to && !reaches(edge.from, edge.to))
      parent.set(edge.to, edge.from)
  return parent
}

/** Ids of the concepts that must NOT be dimmed. */
export function brightSet(index: StoredIndex, mapId: string, selected: string, depth: Depth): Set<string> {
  const ids = index.concepts.filter((c) => c.mapId === mapId).map((c) => c.id)
  if (!ids.includes(selected)) return new Set(ids) // an unknown selection fades nothing
  const limit = depth === 'all' ? Infinity : depth
  const neighbours = new Map<string, string[]>(ids.map((id) => [id, []]))
  for (const edge of index.edges.filter((e) => e.mapId === mapId)) {
    neighbours.get(edge.from)?.push(edge.to)
    neighbours.get(edge.to)?.push(edge.from)
  }
  const bright = new Set([selected])
  let frontier = [selected]
  for (let hop = 0; hop < limit && frontier.length > 0; hop++) {
    const next: string[] = []
    for (const id of frontier)
      for (const other of neighbours.get(id) ?? [])
        if (!bright.has(other)) {
          bright.add(other)
          next.push(other)
        }
    frontier = next
  }
  const parent = parentsOf(index, mapId)
  for (let at = parent.get(selected) ?? null; at; at = parent.get(at) ?? null) bright.add(at)
  return bright
}
