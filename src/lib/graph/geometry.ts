// src/lib/graph/geometry.ts — map geometry in map units: node boxes, edge curves trimmed at node borders, arrowheads,
// label-pill placement and keyboard direction search. Pure: no DOM, no React. Text widths are passed in by the caller.

export interface Point {
  x: number
  y: number
}
export interface Size {
  w: number
  h: number
}
export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}
/** A concept node or a cluster bubble: centre (x, y), size and corner radius. `id` is a concept id or `unit:<unitId>`. */
export interface NodeBox {
  id: string
  x: number
  y: number
  w: number
  h: number
  r: number
}
/** Cubic Bézier [x0, y0, x1, y1, x2, y2, x3, y3]. */
export type Cubic = readonly [number, number, number, number, number, number, number, number]

export const NODE_H = 56
export const NODE_R = 16
export const NODE_MIN_W = 120
export const NODE_MAX_W = 220
export const NODE_PAD_X = 56 // title width + 56 = node width (dot on the left, even padding)
export const NODE_TEXT_MAX = NODE_MAX_W - NODE_PAD_X // 164: longer titles end in "…"
export const BUBBLE_H = 76
export const BUBBLE_R = 22
export const BUBBLE_MIN_W = 200
export const BUBBLE_MAX_W = 300
export const BUBBLE_PAD_X = 64
export const PILL_H = 24
export const PILL_R = 8
export const PILL_PAD_X = 18 // label width + 18 = pill width
export const ARROW_LEN = 9
export const ARROW_HALF = 4.5
export const TIP_GAP = 3 // arrow tip stops this far from the node border
export const TAIL_GAP = 1
export const LABEL_SLOTS: readonly number[] = [0.5, 0.38, 0.62, 0.28, 0.72]

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}
const f1 = (n: number) => String(Math.round(n * 10) / 10)

export const nodeWidth = (titleWidth: number): number =>
  clamp(Math.ceil(titleWidth) + NODE_PAD_X, NODE_MIN_W, NODE_MAX_W)
export const bubbleWidth = (titleWidth: number): number =>
  clamp(Math.ceil(titleWidth) + BUBBLE_PAD_X, BUBBLE_MIN_W, BUBBLE_MAX_W)
export const pillWidth = (labelWidth: number): number => Math.ceil(labelWidth) + PILL_PAD_X

/** Longest prefix of `text` plus "…" that fits `maxWidth`; the text itself when it already fits. */
export function truncateToWidth(text: string, maxWidth: number, measure: (s: string) => number): string {
  if (measure(text) <= maxWidth) return text
  let lo = 0,
    hi = text.length
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (measure(text.slice(0, mid).trimEnd() + '…') <= maxWidth) lo = mid
    else hi = mid - 1
  }
  return text.slice(0, lo).trimEnd() + '…'
}

/** Is the point inside the rounded rectangle of `box`, grown by `grow` on every side? */
export function insideRoundRect(px: number, py: number, box: NodeBox, grow = 0): boolean {
  const hw = box.w / 2 + grow,
    hh = box.h / 2 + grow
  const r = Math.min(box.r + grow, hw, hh)
  const dx = Math.abs(px - box.x),
    dy = Math.abs(py - box.y)
  if (dx > hw || dy > hh) return false
  if (dx <= hw - r || dy <= hh - r) return true
  const cx = dx - (hw - r),
    cy = dy - (hh - r)
  return cx * cx + cy * cy <= r * r
}

export function cubicAt(c: Cubic, t: number): Point {
  const u = 1 - t
  const a = u * u * u,
    b = 3 * u * u * t,
    d = 3 * u * t * t,
    e = t * t * t
  return { x: a * c[0] + b * c[2] + d * c[4] + e * c[6], y: a * c[1] + b * c[3] + d * c[5] + e * c[7] }
}

function splitCubic(c: Cubic, t: number): [Cubic, Cubic] {
  const l = (a: number, b: number) => a + (b - a) * t
  const x01 = l(c[0], c[2]),
    y01 = l(c[1], c[3]),
    x12 = l(c[2], c[4]),
    y12 = l(c[3], c[5]),
    x23 = l(c[4], c[6]),
    y23 = l(c[5], c[7])
  const x012 = l(x01, x12),
    y012 = l(y01, y12),
    x123 = l(x12, x23),
    y123 = l(y12, y23)
  const x = l(x012, x123),
    y = l(y012, y123)
  return [
    [c[0], c[1], x01, y01, x012, y012, x, y],
    [x, y, x123, y123, x23, y23, c[6], c[7]],
  ]
}
/** The part of the curve between parameters t0 < t1. */
export function subCubic(c: Cubic, t0: number, t1: number): Cubic {
  const right = splitCubic(c, t0)[1]
  return splitCubic(right, (t1 - t0) / (1 - t0))[0]
}

/**
 * Centre-to-centre curve between two boxes: leaves and enters vertically when the boxes are mostly above each other
 * (the prototype's S-curve), horizontally when they are side by side, and is a straight line on the diagonal.
 */
export function centreCurve(a: NodeBox, b: NodeBox): Cubic {
  const dx = b.x - a.x,
    dy = b.y - a.y
  const ax = Math.abs(dx),
    ay = Math.abs(dy)
  const s = ax + ay === 0 ? 0 : smoothstep(0.3, 0.7, ay / (ax + ay))
  const al = 0.5 * (1 - s),
    be = 0.5 * s
  return [a.x, a.y, a.x + al * dx, a.y + be * dy, b.x - al * dx, b.y - be * dy, b.x, b.y]
}

/** Clearance kept between a bent edge and a box it routes around. */
export const AVOID_GAP = 14

/** Does the curve run through any of `boxes` (grown by `grow`) between t = 0.08 and 0.92? */
function curveHits(c: Cubic, boxes: readonly NodeBox[], grow: number): NodeBox | null {
  for (let t = 0.08; t <= 0.92; t += 0.04) {
    const p = cubicAt(c, t)
    for (const o of boxes) if (insideRoundRect(p.x, p.y, o, grow)) return o
  }
  return null
}

/**
 * centreCurve, bent sideways around any of `avoid` that it would cross (a cluster bubble sitting between two others),
 * so a line never seems to pass through a third box. Both control points move along the chord's normal; the bend goes
 * to whichever side of the blocking box is nearer. A few tries, then the straightest attempt that cleared, else the
 * original curve.
 */
export function routedCurve(a: NodeBox, b: NodeBox, avoid: readonly NodeBox[]): Cubic {
  const base = centreCurve(a, b)
  const others = avoid.filter((o) => o.id !== a.id && o.id !== b.id)
  if (others.length === 0 || !curveHits(base, others, AVOID_GAP)) return base
  const dx = b.x - a.x,
    dy = b.y - a.y
  const len = Math.hypot(dx, dy) || 1
  const nx = -dy / len,
    ny = dx / len
  const bend = (d: number): Cubic => [
    base[0],
    base[1],
    base[2] + nx * d,
    base[3] + ny * d,
    base[4] + nx * d,
    base[5] + ny * d,
    base[6],
    base[7],
  ]
  let c = base
  let d = 0
  for (let i = 0; i < 6; i++) {
    const o = curveHits(c, others, AVOID_GAP)
    if (!o) return c
    const s = (o.x - a.x) * nx + (o.y - a.y) * ny // signed offset of the blocker from the chord
    const t = clamp(((o.x - a.x) * dx + (o.y - a.y) * dy) / (len * len), 0.2, 0.8)
    const ext = (Math.abs(nx) * o.w) / 2 + (Math.abs(ny) * o.h) / 2 + AVOID_GAP * 2
    const want = Math.abs(s - ext) <= Math.abs(s + ext) ? s - ext : s + ext // lateral position to pass at
    const need = want / (3 * t * (1 - t)) // control-point offset that puts the curve there at t
    d = Math.abs(need) > Math.abs(d) || Math.sign(need) !== Math.sign(d) ? need : d * 1.3
    c = bend(d)
  }
  return curveHits(c, others, AVOID_GAP) ? base : c
}

export interface EdgeGeometry {
  /** SVG path of the visible line: starts at the border of `a`, ends at the base of the arrowhead (or the border of `b`). */
  d: string
  /** Arrowhead at `b` ('' when not drawn). */
  head: string
  /** Arrowhead at `a` ('' unless opts.tail). */
  tail: string
  /** The visible line as a curve; label pills sit on it (cubicAt(curve, t)). */
  curve: Cubic
}

function arrow(tip: Point, base: Point): string {
  let ux = tip.x - base.x,
    uy = tip.y - base.y
  const len = Math.hypot(ux, uy) || 1
  ux /= len
  uy /= len
  const bx = tip.x - ux * ARROW_LEN,
    by = tip.y - uy * ARROW_LEN
  return (
    `M${f1(tip.x)} ${f1(tip.y)}L${f1(bx - uy * ARROW_HALF)} ${f1(by + ux * ARROW_HALF)}` +
    `L${f1(bx + ux * 2)} ${f1(by + uy * 2)}L${f1(bx + uy * ARROW_HALF)} ${f1(by - ux * ARROW_HALF)}Z`
  )
}

/**
 * Geometry of the edge a → b, or null when the boxes touch or overlap (nothing to draw).
 * The arrowhead (opts.head, default true) points into `b`; opts.tail adds one pointing into `a` (two-way cluster edges).
 */
export function edgeGeometry(
  a: NodeBox,
  b: NodeBox,
  opts: { head?: boolean; tail?: boolean; avoid?: readonly NodeBox[] } = {},
): EdgeGeometry | null {
  const head = opts.head ?? true,
    tail = opts.tail ?? false
  if (Math.abs(b.x - a.x) + Math.abs(b.y - a.y) < 1) return null
  const c = opts.avoid ? routedCurve(a, b, opts.avoid) : centreCurve(a, b)
  const mid = cubicAt(c, 0.5)
  const gapA = tail ? TIP_GAP : TAIL_GAP,
    gapB = head ? TIP_GAP : TAIL_GAP
  if (insideRoundRect(mid.x, mid.y, a, gapA) || insideRoundRect(mid.x, mid.y, b, gapB)) return null
  // Largest t in [lo, hi] (or smallest, when `rising` is false) for which the predicate still holds.
  const bisect = (lo: number, hi: number, holds: (p: Point) => boolean) => {
    for (let i = 0; i < 16; i++) {
      const m = (lo + hi) / 2
      if (holds(cubicAt(c, m))) lo = m
      else hi = m
    }
    return (lo + hi) / 2
  }
  const tA = bisect(0, 0.5, (p) => insideRoundRect(p.x, p.y, a, gapA)) // leaves a (+gap)
  const tB = bisect(0.5, 1, (p) => !insideRoundRect(p.x, p.y, b, gapB)) // reaches b (+gap)
  const tailFits = tail && !insideRoundRect(mid.x, mid.y, a, gapA + ARROW_LEN)
  const headFits = head && !insideRoundRect(mid.x, mid.y, b, gapB + ARROW_LEN)
  const t0 = tailFits ? bisect(tA, 0.5, (p) => insideRoundRect(p.x, p.y, a, gapA + ARROW_LEN)) : tA
  const t1 = headFits ? bisect(0.5, tB, (p) => !insideRoundRect(p.x, p.y, b, gapB + ARROW_LEN)) : tB
  if (t1 - t0 < 1e-4) return null
  const curve = subCubic(c, t0, t1)
  const d =
    `M${f1(curve[0])} ${f1(curve[1])}C${f1(curve[2])} ${f1(curve[3])} ${f1(curve[4])} ${f1(curve[5])} ` +
    `${f1(curve[6])} ${f1(curve[7])}`
  return {
    d,
    head: headFits ? arrow(cubicAt(c, tB), cubicAt(c, t1)) : '',
    tail: tailFits ? arrow(cubicAt(c, tA), cubicAt(c, t0)) : '',
    curve,
  }
}

/**
 * Geometry of a concept connection drawn so the arrow reads like the sentence (edgeSentence: "{to} — {label} —
 * {from}"): the line leaves `to` (the concept the label describes) and its arrowhead points into `from` (the broader
 * concept), so "BFS —part of→ Graph Theory". `head` is the arrowhead at `from`; `tail` adds one at `to` (merged
 * cluster edges that run both ways). The hierarchy (parent = from) is untouched; only the drawing runs to → from.
 */
export function relationGeometry(
  from: NodeBox,
  to: NodeBox,
  opts: { head?: boolean; tail?: boolean; avoid?: readonly NodeBox[] } = {},
): EdgeGeometry | null {
  return edgeGeometry(to, from, opts)
}

const overlaps = (ax: number, ay: number, aw: number, ah: number, b: NodeBox | LabelBox, pad: number) =>
  Math.abs(ax - b.x) * 2 < aw + b.w + pad * 2 && Math.abs(ay - b.y) * 2 < ah + b.h + pad * 2

export interface LabelBox {
  id: string
  x: number
  y: number
  w: number
  h: number
}
/**
 * Where each label pill sits (its centre). Greedy, in the given order: the first of LABEL_SLOTS along the edge whose
 * pill touches no node box and no pill placed before it; the midpoint when every slot is taken.
 */
export function placeLabels(
  edges: ReadonlyArray<{ id: string; curve: Cubic; w: number }>,
  obstacles: readonly NodeBox[],
): Map<string, Point> {
  const placed: LabelBox[] = []
  const out = new Map<string, Point>()
  for (const e of edges) {
    let best: Point | null = null
    for (const t of LABEL_SLOTS) {
      const p = cubicAt(e.curve, t)
      const free =
        !obstacles.some((o) => overlaps(p.x, p.y, e.w, PILL_H, o, 2)) &&
        !placed.some((o) => overlaps(p.x, p.y, e.w, PILL_H, o, 2))
      if (free) {
        best = p
        break
      }
    }
    best ??= cubicAt(e.curve, 0.5)
    const at = { x: Math.round(best.x), y: Math.round(best.y) }
    placed.push({ id: e.id, x: at.x, y: at.y, w: e.w, h: PILL_H })
    out.set(e.id, at)
  }
  return out
}

export function boundsOf(boxes: Iterable<NodeBox>): Bounds | null {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const b of boxes) {
    minX = Math.min(minX, b.x - b.w / 2)
    maxX = Math.max(maxX, b.x + b.w / 2)
    minY = Math.min(minY, b.y - b.h / 2)
    maxY = Math.max(maxY, b.y + b.h / 2)
  }
  return minX === Infinity ? null : { minX, minY, maxX, maxY }
}

export type Direction = 'up' | 'down' | 'left' | 'right'
/**
 * Arrow-key navigation: the nearest box in that direction. Boxes inside a 45° cone win; cost = distance along the
 * arrow + 2 × distance across it. Falls back to anything in that half-plane; null when there is nothing.
 */
export function nearestInDirection(boxes: readonly NodeBox[], fromId: string, dir: Direction): string | null {
  const from = boxes.find((b) => b.id === fromId)
  if (!from) return null
  let best: string | null = null,
    bestCost = Infinity
  for (const b of boxes) {
    if (b.id === fromId) continue
    const dx = b.x - from.x,
      dy = b.y - from.y
    const along = dir === 'right' ? dx : dir === 'left' ? -dx : dir === 'down' ? dy : -dy
    const across = Math.abs(dir === 'left' || dir === 'right' ? dy : dx)
    if (along <= 4) continue
    const cost = along + 2 * across + (across > along ? 100_000 : 0)
    if (cost < bestCost) {
      bestCost = cost
      best = b.id
    }
  }
  return best
}

/**
 * Reading order kept together by group (a unit): groups come in the reading order of their first box, and each group's
 * boxes follow in reading order before the next group starts. Boxes without a group stand alone. The Tab order of link
 * and connect mode, so Tab walks one unit at a time instead of zig-zagging across every unit on the same row.
 */
export function groupedReadingOrder(
  boxes: readonly NodeBox[],
  groupOf: (id: string) => string | undefined,
): string[] {
  const flat = readingOrder(boxes)
  const groups = new Map<string, string[]>()
  for (const id of flat) {
    const g = groupOf(id) ?? `solo:${id}`
    const list = groups.get(g)
    if (list) list.push(id)
    else groups.set(g, [id])
  }
  return [...groups.values()].flat()
}

/** Keys in reading order (rows of 48 map units, left to right): the Tab order of link mode. */
export function readingOrder(boxes: readonly NodeBox[]): string[] {
  return [...boxes]
    .sort((p, q) => Math.round(p.y / 48) - Math.round(q.y / 48) || p.x - q.x || (p.id < q.id ? -1 : 1))
    .map((b) => b.id)
}
