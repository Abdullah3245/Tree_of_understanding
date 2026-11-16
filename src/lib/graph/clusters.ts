// src/lib/graph/clusters.ts — units and cluster bubbles (R8): what the map draws when some units are collapsed.
// A collapsed unit becomes one bubble at the centroid of its concepts; edges that touch it are merged into one line
// per neighbour; edges inside it are not drawn. Pure: widths are supplied by the caller.
import {
  BUBBLE_H,
  BUBBLE_R,
  NODE_H,
  NODE_R,
  boundsOf,
  type Bounds,
  type NodeBox,
  type Point,
} from '@/lib/graph/geometry'
import { subtree } from '@/lib/graph/hierarchy'
import type { Concept, ConceptEdge, Hierarchy, Id, Unit } from '@/lib/model/types'

export const bubbleKey = (unitId: Id): string => `unit:${unitId}`
export const isBubbleKey = (key: string): boolean => key.startsWith('unit:')
export const unitIdOfKey = (key: string): Id => key.slice(5)
/** Scene edges that touch a bubble are keyed `agg:<a>|<b>`. */
export const isAggKey = (key: string): boolean => key.startsWith('agg:')

export interface SceneBubble {
  key: string // bubbleKey(unitId)
  unitId: Id
  name: string
  conceptIds: Id[]
  box: NodeBox
  scale: number // 1 … 8: how much larger than its map size the bubble is drawn
}
export interface SceneEdge {
  key: string // the edge id, or `agg:<a>|<b>` for an edge that touches a bubble
  a: string // box keys: a stands for the edge's `from` (the broader concept), b for its `to`
  b: string
  label: string // the edge's label, or "3 links" when several edges are merged
  edgeIds: Id[] // the underlying edges (exactly one for a plain edge)
  head: boolean // arrowhead at a: the arrow reads like the sentence, b —label→ a (see relationGeometry)
  tail: boolean // arrowhead at b as well (merged edges that run both ways)
}
export interface Scene {
  concepts: Concept[] // visible concepts, in document order
  bubbles: SceneBubble[] // one per collapsed unit that has concepts, in unit order
  edges: SceneEdge[]
  boxes: Map<string, NodeBox> // every visible concept (by id) and bubble (by key)
  rep: Map<Id, string> // concept id → key of the box that stands for it
  bounds: Bounds | null
}
export interface SceneInput {
  concepts: readonly Concept[]
  edges: readonly ConceptEdge[]
  units: readonly Unit[]
  conceptWidth(c: Concept): number
  bubbleWidth(u: Unit): number
  /** From bubbleScaleFor(k): 1, 2, 4 or 8. A bubble never grows beyond the area its concepts occupied. */
  bubbleScale?: number
}

export function centroid(points: readonly Point[]): Point {
  let x = 0,
    y = 0
  for (const p of points) {
    x += p.x
    y += p.y
  }
  const n = Math.max(1, points.length)
  return { x: Math.round(x / n), y: Math.round(y / n) }
}

export function buildScene(input: SceneInput): Scene {
  const { concepts, edges, units, bubbleScale = 1 } = input
  const collapsed = new Map(units.filter((u) => u.collapsed).map((u) => [u.id, u]))
  const members = new Map<Id, Concept[]>()
  const visible: Concept[] = []
  const boxes = new Map<string, NodeBox>()
  const rep = new Map<Id, string>()
  for (const c of concepts) {
    if (c.unitId !== undefined && collapsed.has(c.unitId)) {
      const list = members.get(c.unitId)
      if (list) list.push(c)
      else members.set(c.unitId, [c])
      rep.set(c.id, bubbleKey(c.unitId))
    } else {
      visible.push(c)
      rep.set(c.id, c.id)
      boxes.set(c.id, { id: c.id, x: c.x, y: c.y, w: input.conceptWidth(c), h: NODE_H, r: NODE_R })
    }
  }
  const bubbles: SceneBubble[] = []
  for (const u of units) {
    const list = members.get(u.id)
    if (!list) continue
    const at = centroid(list)
    const w = input.bubbleWidth(u)
    const xs = list.map((c) => c.x),
      ys = list.map((c) => c.y)
    const roomW = Math.max(...xs) - Math.min(...xs) + input.conceptWidth(list[0]!)
    const roomH = Math.max(...ys) - Math.min(...ys) + NODE_H
    const scale = Math.max(1, Math.min(bubbleScale, roomW / w, roomH / BUBBLE_H))
    const key = bubbleKey(u.id)
    const box: NodeBox = { id: key, x: at.x, y: at.y, w: w * scale, h: BUBBLE_H * scale, r: BUBBLE_R * scale }
    boxes.set(key, box)
    bubbles.push({ key, unitId: u.id, name: u.name, conceptIds: list.map((c) => c.id), box, scale })
  }
  const out: SceneEdge[] = []
  const merged = new Map<string, SceneEdge>()
  for (const e of edges) {
    const a = rep.get(e.from),
      b = rep.get(e.to)
    if (a === undefined || b === undefined || a === b) continue
    if (!isBubbleKey(a) && !isBubbleKey(b)) {
      out.push({ key: e.id, a, b, label: e.label, edgeIds: [e.id], head: true, tail: false })
      continue
    }
    const forward = merged.get(`${a}|${b}`),
      backward = merged.get(`${b}|${a}`)
    const hit = forward ?? backward
    if (!hit) {
      const made: SceneEdge = {
        key: `agg:${a}|${b}`,
        a,
        b,
        label: e.label,
        edgeIds: [e.id],
        head: true,
        tail: false,
      }
      merged.set(`${a}|${b}`, made)
      out.push(made)
    } else {
      hit.edgeIds.push(e.id)
      hit.label = `${hit.edgeIds.length} links`
      if (backward && !forward) hit.tail = true
    }
  }
  return { concepts: visible, bubbles, edges: out, boxes, rep, bounds: boundsOf(boxes.values()) }
}

/**
 * Units suggested for a map that has none ("Simplified view" on a hand-made map): every branch below a root
 * (a child of a root together with everything under it) that holds at least `minSize` concepts without a unit.
 */
export function branchUnits(
  concepts: readonly Concept[],
  hierarchy: Hierarchy,
  minSize = 2,
): Array<{ name: string; conceptIds: Id[] }> {
  const byId = new Map(concepts.map((c) => [c.id, c]))
  const out: Array<{ name: string; conceptIds: Id[] }> = []
  for (const root of hierarchy.roots)
    for (const child of hierarchy.childrenOf.get(root) ?? []) {
      const ids = subtree(hierarchy, child).filter((id) => byId.get(id)?.unitId === undefined)
      if (ids.length >= minSize) out.push({ name: byId.get(child)?.name ?? 'Unit', conceptIds: ids })
    }
  return out
}
