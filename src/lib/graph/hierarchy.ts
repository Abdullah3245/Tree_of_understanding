// src/lib/graph/hierarchy.ts — the tree that the map's "path to root" and the Folders view share.
// A concept's parent is the `from` of its first incoming edge (edge array order) that does not create a cycle; no parent → root.
// childrenOf and roots keep the order of the `concepts` array.
import type { Concept, ConceptEdge, Hierarchy, Id } from '@/lib/model/types'

export function buildHierarchy(concepts: readonly Concept[], edges: readonly ConceptEdge[]): Hierarchy {
  const ids = new Set(concepts.map((c) => c.id))
  const parentOf = new Map<Id, Id | null>(concepts.map((c) => [c.id, null]))
  for (const e of edges) {
    if (!ids.has(e.from) || !ids.has(e.to) || parentOf.get(e.to) !== null) continue
    let a: Id | null = e.from,
      cycle = false
    const seen = new Set<Id>()
    while (a !== null && !seen.has(a)) {
      if (a === e.to) {
        cycle = true
        break
      }
      seen.add(a)
      a = parentOf.get(a) ?? null
    }
    if (!cycle) parentOf.set(e.to, e.from)
  }
  const childrenOf = new Map<Id, Id[]>(concepts.map((c) => [c.id, []]))
  const roots: Id[] = []
  for (const c of concepts) {
    const p = parentOf.get(c.id) ?? null
    if (p === null) roots.push(c.id)
    else childrenOf.get(p)!.push(c.id)
  }
  const depthOf = new Map<Id, number>()
  const visit = (id: Id, d: number) => {
    depthOf.set(id, d)
    for (const k of childrenOf.get(id) ?? []) visit(k, d + 1)
  }
  roots.forEach((r) => visit(r, 0))
  return { parentOf, childrenOf, roots, depthOf }
}

/** [id, parent, grandparent, …, root]. Empty when the id is unknown. */
export function pathToRoot(h: Hierarchy, id: Id): Id[] {
  const out: Id[] = []
  let at: Id | null = h.parentOf.has(id) ? id : null
  while (at !== null && !out.includes(at)) {
    out.push(at)
    at = h.parentOf.get(at) ?? null
  }
  return out
}

/** The concept and everything below it, parents before children. */
export function subtree(h: Hierarchy, id: Id): Id[] {
  const out: Id[] = []
  const visit = (at: Id) => {
    out.push(at)
    for (const k of h.childrenOf.get(at) ?? []) visit(k)
  }
  if (h.parentOf.has(id)) visit(id)
  return out
}
