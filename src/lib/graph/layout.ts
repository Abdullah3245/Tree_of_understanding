// src/lib/graph/layout.ts — automatic positions: "Tidy layout", maps that arrive without positions, and a free spot
// for a new concept. Left-to-right tidy trees (nodes are wide and short, so rows are cheap), one block per unit or
// per free-standing tree, blocks packed in rows. Deterministic and pure.
import { NODE_H, type NodeBox, type Point, type Size } from '@/lib/graph/geometry'
import { buildHierarchy } from '@/lib/graph/hierarchy'
import type { Concept, ConceptEdge, Id, Unit } from '@/lib/model/types'

export interface LayoutInput {
  concepts: readonly Concept[]
  edges: readonly ConceptEdge[]
  units: readonly Unit[]
  widthOf(c: Concept): number
}
export interface LayoutOptions {
  colGap: number // between a parent's column and its children's column (room for the label pill)
  rowGap: number // between two rows
  blockGap: number // between two blocks (units / separate trees)
  origin: Point // top-left corner of the whole layout
  aspect: number // preferred width : height of the packed blocks
}
export const LAYOUT_DEFAULTS: LayoutOptions = {
  colGap: 120,
  rowGap: 36,
  blockGap: 160,
  origin: { x: 160, y: 160 },
  aspect: 1.5,
}

interface Block {
  w: number
  h: number
  at: Map<Id, Point> // node centres relative to the block's top-left corner
}

function layoutForest(
  concepts: readonly Concept[],
  edges: readonly ConceptEdge[],
  widthOf: (c: Concept) => number,
  o: LayoutOptions,
  split: boolean,
): Block[] {
  const ids = new Set(concepts.map((c) => c.id))
  const h = buildHierarchy(
    concepts,
    edges.filter((e) => ids.has(e.from) && ids.has(e.to)),
  )
  const byId = new Map(concepts.map((c) => [c.id, c]))
  const pitch = NODE_H + o.rowGap
  const blocks: Block[] = []
  let colW: number[] = []
  let rowOf = new Map<Id, number>() // fractional row index
  let members: Id[] = []
  let cursor = 0
  const place = (id: Id, depth: number): number => {
    members.push(id)
    colW[depth] = Math.max(colW[depth] ?? 0, widthOf(byId.get(id)!))
    const kids = h.childrenOf.get(id) ?? []
    let row: number
    if (kids.length === 0) row = cursor++
    else {
      const rows = kids.map((k) => place(k, depth + 1))
      row = (rows[0]! + rows[rows.length - 1]!) / 2
    }
    rowOf.set(id, row)
    return row
  }
  const flush = () => {
    if (members.length === 0) return
    const colX: number[] = []
    let x = 0
    colW.forEach((w, d) => {
      colX[d] = x + w / 2
      x += w + o.colGap
    })
    const at = new Map<Id, Point>()
    for (const id of members)
      at.set(id, { x: colX[h.depthOf.get(id) ?? 0]!, y: rowOf.get(id)! * pitch + NODE_H / 2 })
    blocks.push({ w: x - o.colGap, h: (cursor - 1) * pitch + NODE_H, at })
    colW = []
    rowOf = new Map()
    members = []
    cursor = 0
  }
  for (const root of h.roots) {
    place(root, 0)
    if (split) flush()
  }
  flush()
  return blocks
}

/** New centre for every concept. Concepts of one unit stay together; other trees are packed around them. */
export function layoutMap(input: LayoutInput, options: Partial<LayoutOptions> = {}): Map<Id, Point> {
  const o = { ...LAYOUT_DEFAULTS, ...options }
  const unitIds = new Set(input.units.map((u) => u.id))
  const blocks: Block[] = []
  for (const u of input.units) {
    const own = input.concepts.filter((c) => c.unitId === u.id)
    blocks.push(...layoutForest(own, input.edges, input.widthOf, o, false))
  }
  const free = input.concepts.filter((c) => c.unitId === undefined || !unitIds.has(c.unitId))
  blocks.push(...layoutForest(free, input.edges, input.widthOf, o, true))
  if (blocks.length === 0) return new Map()
  const area = blocks.reduce((sum, b) => sum + (b.w + o.blockGap) * (b.h + o.blockGap), 0)
  const rowLimit = Math.max(...blocks.map((b) => b.w), Math.sqrt(area * o.aspect))
  const out = new Map<Id, Point>()
  let x = 0,
    y = 0,
    rowH = 0
  for (const b of blocks) {
    if (x > 0 && x + b.w > rowLimit) {
      x = 0
      y += rowH + o.blockGap
      rowH = 0
    }
    for (const [id, p] of b.at)
      out.set(id, { x: Math.round(o.origin.x + x + p.x), y: Math.round(o.origin.y + y + p.y) })
    x += b.w + o.blockGap
    rowH = Math.max(rowH, b.h)
  }
  return out
}

/** True for a map whose concepts were never placed (most of them share one position). */
export function needsLayout(concepts: readonly Concept[]): boolean {
  if (concepts.length < 2) return false
  const spots = new Set(concepts.map((c) => `${Math.round(c.x)},${Math.round(c.y)}`))
  return spots.size <= concepts.length / 2
}

/**
 * A centre for a new node of `size` near `near` that keeps `gap` clear of every existing box:
 * `near` itself when it is free, else the closest free cell on a grid of rings around it (below wins over above,
 * right over left).
 */
export function findFreeSpot(
  boxes: Iterable<NodeBox>,
  near: Point,
  size: Size = { w: 160, h: NODE_H },
  gap = 24,
): Point {
  const all = [...boxes]
  const free = (x: number, y: number) =>
    !all.some(
      (b) => Math.abs(x - b.x) * 2 < size.w + b.w + gap * 2 && Math.abs(y - b.y) * 2 < size.h + b.h + gap * 2,
    )
  const stepX = size.w + gap,
    stepY = size.h + gap
  for (let ring = 0; ring <= 24; ring++) {
    const cells: Array<[number, number]> = []
    for (let i = -ring; i <= ring; i++)
      for (let j = -ring; j <= ring; j++) if (Math.max(Math.abs(i), Math.abs(j)) === ring) cells.push([i, j])
    cells.sort(
      (p, q) =>
        Math.hypot(p[0] * stepX, p[1] * stepY) - Math.hypot(q[0] * stepX, q[1] * stepY) ||
        q[1] - p[1] ||
        q[0] - p[0],
    )
    for (const [i, j] of cells) {
      const x = Math.round(near.x + i * stepX),
        y = Math.round(near.y + j * stepY)
      if (free(x, y)) return { x, y }
    }
  }
  return { x: Math.round(near.x), y: Math.round(near.y) }
}
