// src/features/map/motionPlan.ts — pure timing for the map's staggered moments (plan 60 §3, plan 30 §13). Each returns
// per-key delays in ms; the map hands them to nodes and edges as CSS custom properties, so nothing animates per frame
// in React and pan / zoom stay untouched.
import type { MapGraph } from '@/lib/graph/focus'
import type { Id } from '@/lib/model/types'

/** Depth change: newly lit concepts wait hop distance × 40 ms, capped at 120 ms. */
export const HOP_STEP_MS = 40
export const HOP_CAP_MS = 120
/** Link mode: target badges pop in left to right, 20 ms apart, capped at 200 ms. */
export const BADGE_STEP_MS = 20
export const BADGE_CAP_MS = 200
/** Cluster expand: members fly out 12 ms apart, capped at 180 ms. */
export const EXPAND_STEP_MS = 12
export const EXPAND_CAP_MS = 180

/** Undirected hop distance from `from` to every concept it reaches (`from` itself is 0). */
export function hopDistances(graph: MapGraph, from: Id): Map<Id, number> {
  const dist = new Map<Id, number>()
  if (!graph.neighbours.has(from)) return dist
  dist.set(from, 0)
  let frontier: Id[] = [from]
  for (let hop = 1; frontier.length > 0; hop++) {
    const next: Id[] = []
    for (const id of frontier)
      for (const n of graph.neighbours.get(id) ?? [])
        if (!dist.has(n)) {
          dist.set(n, hop)
          next.push(n)
        }
    frontier = next
  }
  return dist
}

/** Ripple delay per lit concept: hop distance × 40 ms (cap 120). Unreached concepts get none. */
export function rippleDelays(graph: MapGraph, from: Id, lit: ReadonlySet<Id>): Map<Id, number> {
  const out = new Map<Id, number>()
  for (const [id, hops] of hopDistances(graph, from))
    if (lit.has(id) && hops > 0) out.set(id, Math.min(hops * HOP_STEP_MS, HOP_CAP_MS))
  return out
}

/** Badge delay per key, in left-to-right order of x (ties keep input order). */
export function badgeDelays(items: Iterable<{ key: string; x: number }>): Map<string, number> {
  const sorted = [...items].sort((a, b) => a.x - b.x)
  return new Map(sorted.map((it, i) => [it.key, Math.min(i * BADGE_STEP_MS, BADGE_CAP_MS)]))
}

/** Expand stagger: the i-th released concept waits min(i × 12, 180) ms. */
export function expandDelays(keys: Iterable<string>): Map<string, number> {
  return new Map([...keys].map((key, i) => [key, Math.min(i * EXPAND_STEP_MS, EXPAND_CAP_MS)]))
}
