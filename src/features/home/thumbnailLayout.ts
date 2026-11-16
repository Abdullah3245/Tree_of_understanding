// src/features/home/thumbnailLayout.ts — a map card's picture, drawn from the map's REAL concepts (plan 60 §6.1):
// the student's own arrangement (concept x / y) scaled into a 300 × 148 box with 16 px padding. Roots are brand blue, the
// rest white; edges are hairlines between box centres. Above 60 concepts the map's units are drawn as dashed bubbles
// instead (one per unit at its members' centroid), plus any concept that sits outside a unit.
import type { Concept, ConceptEdge, Hierarchy, Id, Unit } from '@/lib/model/types'

export const THUMB_W = 300
export const THUMB_H = 148
export const THUMB_PAD = 16
export const THUMB_BUBBLE_THRESHOLD = 60

export interface ThumbBox {
  id: Id
  x: number // centre
  y: number
  w: number
  h: number
  root: boolean
}
export interface ThumbBubble {
  id: Id
  x: number
  y: number
  r: number
  count: number
}
export interface ThumbLine {
  id: Id
  x1: number
  y1: number
  x2: number
  y2: number
}
export interface ThumbLayout {
  boxes: ThumbBox[]
  bubbles: ThumbBubble[]
  lines: ThumbLine[]
}

export interface ThumbInput {
  concepts: readonly Concept[]
  edges: readonly ConceptEdge[]
  units: readonly Unit[]
  hierarchy: Hierarchy | undefined
}

/** Box size shrinks on denser maps so neighbours do not merge into one blob. */
export function boxSize(count: number): { w: number; h: number } {
  if (count <= 16) return { w: 28, h: 10 }
  if (count <= 32) return { w: 20, h: 8 }
  return { w: 14, h: 6 }
}

export function layoutThumbnail({ concepts, edges, units, hierarchy }: ThumbInput): ThumbLayout {
  if (concepts.length === 0) return { boxes: [], bubbles: [], lines: [] }
  const bubbleMode = concepts.length > THUMB_BUBBLE_THRESHOLD && units.length > 0
  const unitIds = new Set(units.map((u) => u.id))

  // Points to place: concepts (outside a unit in bubble mode) and unit centroids.
  type Pt = { id: Id; x: number; y: number; kind: 'box' | 'bubble'; count: number }
  const pts: Pt[] = []
  const members = new Map<Id, Concept[]>()
  for (const c of concepts) {
    if (bubbleMode && c.unitId && unitIds.has(c.unitId)) {
      const list = members.get(c.unitId)
      if (list) list.push(c)
      else members.set(c.unitId, [c])
    } else pts.push({ id: c.id, x: c.x, y: c.y, kind: 'box', count: 1 })
  }
  for (const [unitId, list] of members) {
    const x = list.reduce((s, c) => s + c.x, 0) / list.length
    const y = list.reduce((s, c) => s + c.y, 0) / list.length
    pts.push({ id: unitId, x, y, kind: 'bubble', count: list.length })
  }

  const { w, h } = boxSize(bubbleMode ? pts.length : concepts.length)
  const maxR = bubbleMode ? Math.min(22, (THUMB_H - THUMB_PAD * 2) / 4) : 0
  const halfW = bubbleMode ? Math.max(w / 2, maxR) : w / 2
  const halfH = bubbleMode ? Math.max(h / 2, maxR) : h / 2

  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minY = Math.min(...ys),
    maxY = Math.max(...ys)
  const spanX = maxX - minX,
    spanY = maxY - minY
  const availW = THUMB_W - THUMB_PAD * 2 - halfW * 2
  const availH = THUMB_H - THUMB_PAD * 2 - halfH * 2
  const scale = Math.min(spanX > 0 ? availW / spanX : Infinity, spanY > 0 ? availH / spanY : Infinity, 0.6)
  const k = Number.isFinite(scale) ? scale : 0.6
  // Centre the drawing in the box.
  const offX = (THUMB_W - spanX * k) / 2 - minX * k
  const offY = (THUMB_H - spanY * k) / 2 - minY * k
  const place = (x: number, y: number) => ({ x: round(x * k + offX), y: round(y * k + offY) })

  const roots = new Set(hierarchy?.roots ?? [])
  const at = new Map<Id, { x: number; y: number }>()
  const boxes: ThumbBox[] = []
  const bubbles: ThumbBubble[] = []
  const largest = Math.max(1, ...pts.filter((p) => p.kind === 'bubble').map((p) => p.count))
  for (const p of pts) {
    const pos = place(p.x, p.y)
    at.set(p.id, pos)
    if (p.kind === 'box') boxes.push({ id: p.id, ...pos, w, h, root: roots.has(p.id) })
    else
      bubbles.push({
        id: p.id,
        ...pos,
        r: round(10 + (maxR - 10) * Math.sqrt(p.count / largest)),
        count: p.count,
      })
  }

  // Edges: between placed points; in bubble mode an edge attaches to its concept's bubble, and edges inside one
  // bubble are dropped. Each pair is drawn once.
  const unitOf = new Map(concepts.map((c) => [c.id, c.unitId]))
  const where = (id: Id): Id | undefined => {
    if (at.has(id)) return id
    const unit = unitOf.get(id)
    return unit && at.has(unit) ? unit : undefined
  }
  const seen = new Set<string>()
  const lines: ThumbLine[] = []
  for (const e of edges) {
    const a = where(e.from),
      b = where(e.to)
    if (!a || !b || a === b) continue
    const pair = a < b ? `${a}|${b}` : `${b}|${a}`
    if (seen.has(pair)) continue
    seen.add(pair)
    const p = at.get(a)!,
      q = at.get(b)!
    lines.push({ id: e.id, x1: p.x, y1: p.y, x2: q.x, y2: q.y })
  }
  return { boxes, bubbles, lines }
}

const round = (n: number) => Math.round(n * 10) / 10
