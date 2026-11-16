import { NODE_H, NODE_R, type NodeBox } from '@/lib/graph/geometry'
import { buildHierarchy } from '@/lib/graph/hierarchy'
import { LAYOUT_DEFAULTS, findFreeSpot, layoutMap, needsLayout } from '@/lib/graph/layout'
import type { Concept, ConceptEdge, Id, Unit } from '@/lib/model/types'
import { M_FIFTY, M_SCALE, scaleDataset } from '@/lib/sample/datasets/scale'
import { buildStarterMaps } from '@/lib/sample/starter'

const widthOf = (c: Concept) => Math.min(220, 70 + c.name.length * 8)
const starter = buildStarterMaps()
const scaleIndex = scaleDataset.buildIndex([])
const mapOf = (
  src: { concepts: Concept[]; edges: ConceptEdge[]; units: Unit[] },
  mapId: Id,
): { concepts: Concept[]; edges: ConceptEdge[]; units: Unit[] } => ({
  concepts: src.concepts.filter((c) => c.mapId === mapId),
  edges: src.edges.filter((e) => e.mapId === mapId),
  units: src.units.filter((u) => u.mapId === mapId),
})
const maps = {
  algorithms: mapOf(starter, 'm_algorithms'),
  biology: mapOf(starter, 'm_biology'),
  hci: mapOf(starter, 'm_hci'),
  fifty: mapOf(scaleIndex, M_FIFTY),
  scale: mapOf(scaleIndex, M_SCALE),
}

function overlapping(
  m: { concepts: Concept[] },
  at: Map<Id, { x: number; y: number }>,
  gap: number,
): string[] {
  const out: string[] = []
  for (let i = 0; i < m.concepts.length; i++)
    for (let j = i + 1; j < m.concepts.length; j++) {
      const a = m.concepts[i]!,
        b = m.concepts[j]!
      const pa = at.get(a.id)!,
        pb = at.get(b.id)!
      if (
        Math.abs(pa.x - pb.x) * 2 < widthOf(a) + widthOf(b) + gap * 2 &&
        Math.abs(pa.y - pb.y) * 2 < NODE_H * 2 + gap * 2
      )
        out.push(`${a.id}/${b.id}`)
    }
  return out
}

describe('layoutMap', () => {
  it.each(Object.entries(maps))(
    '%s: every concept gets a place and no two nodes come closer than 16',
    (_name, m) => {
      const at = layoutMap({ ...m, widthOf })
      expect(at.size).toBe(m.concepts.length)
      for (const p of at.values()) expect(Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true)
      expect(overlapping(m, at, 16)).toEqual([])
    },
  )
  it('puts children one column to the right of their parent, centred on it', () => {
    const m = maps.biology
    const noUnits = { ...m, units: [], concepts: m.concepts.map(({ unitId: _u, ...c }) => c) }
    const at = layoutMap({ ...noUnits, widthOf })
    const h = buildHierarchy(noUnits.concepts, noUnits.edges)
    for (const c of noUnits.concepts) {
      const kids = h.childrenOf.get(c.id) ?? []
      if (kids.length === 0) continue
      const ys = kids.map((k) => at.get(k)!.y)
      for (const k of kids) expect(at.get(k)!.x).toBeGreaterThan(at.get(c.id)!.x + LAYOUT_DEFAULTS.colGap)
      expect(at.get(c.id)!.y).toBeCloseTo((ys[0]! + ys[ys.length - 1]!) / 2, 0)
    }
    const leafYs = noUnits.concepts
      .filter((c) => (h.childrenOf.get(c.id) ?? []).length === 0)
      .map((c) => at.get(c.id)!.y)
      .sort((a, b) => a - b)
    expect(leafYs[1]! - leafYs[0]!).toBe(NODE_H + LAYOUT_DEFAULTS.rowGap)
  })
  it('keeps the concepts of a unit together', () => {
    const m = maps.scale
    const at = layoutMap({ ...m, widthOf })
    const rect = (unitId: Id) => {
      const ps = m.concepts.filter((c) => c.unitId === unitId).map((c) => at.get(c.id)!)
      return {
        minX: Math.min(...ps.map((p) => p.x)),
        maxX: Math.max(...ps.map((p) => p.x)),
        minY: Math.min(...ps.map((p) => p.y)),
        maxY: Math.max(...ps.map((p) => p.y)),
      }
    }
    const rects = m.units.map((u) => rect(u.id))
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!,
          b = rects[j]!
        const apart = a.maxX < b.minX || b.maxX < a.minX || a.maxY < b.minY || b.maxY < a.minY
        expect(apart, `units ${i} and ${j}`).toBe(true)
      }
    const all = [...at.values()]
    const w = Math.max(...all.map((p) => p.x)) - Math.min(...all.map((p) => p.x))
    const hgt = Math.max(...all.map((p) => p.y)) - Math.min(...all.map((p) => p.y))
    expect(w / hgt).toBeGreaterThan(0.6)
    expect(w / hgt).toBeLessThan(2.6)
  })
  it('is deterministic, starts at the origin and lays out 150 concepts in a few milliseconds', () => {
    const m = maps.scale
    const first = layoutMap({ ...m, widthOf })
    const t0 = performance.now()
    const again = layoutMap({ ...m, widthOf })
    expect(performance.now() - t0).toBeLessThan(30)
    expect([...again]).toEqual([...first])
    const boxes = m.concepts.map((c) => ({
      x: first.get(c.id)!.x - widthOf(c) / 2,
      y: first.get(c.id)!.y - NODE_H / 2,
    }))
    expect(Math.min(...boxes.map((b) => b.x))).toBeGreaterThanOrEqual(LAYOUT_DEFAULTS.origin.x - 1)
    expect(Math.min(...boxes.map((b) => b.y))).toBe(LAYOUT_DEFAULTS.origin.y)
    expect(layoutMap({ concepts: [], edges: [], units: [], widthOf }).size).toBe(0)
  })
})

describe('needsLayout', () => {
  it('is true only when most concepts share one position', () => {
    expect(needsLayout(maps.algorithms.concepts)).toBe(false)
    expect(needsLayout(maps.algorithms.concepts.map((c) => ({ ...c, x: 0, y: 0 })))).toBe(true)
    expect(needsLayout(maps.algorithms.concepts.slice(0, 1))).toBe(false)
  })
})

describe('findFreeSpot', () => {
  const boxes: NodeBox[] = maps.algorithms.concepts.map((c) => ({
    id: c.id,
    x: c.x,
    y: c.y,
    w: widthOf(c),
    h: NODE_H,
    r: NODE_R,
  }))
  const clear = (p: { x: number; y: number }) =>
    boxes.every(
      (b) => Math.abs(p.x - b.x) * 2 >= 160 + b.w + 48 || Math.abs(p.y - b.y) * 2 >= NODE_H * 2 + 48,
    )
  it('keeps a free point and moves an occupied one to the nearest free cell', () => {
    expect(findFreeSpot(boxes, { x: 2000, y: 2000 })).toEqual({ x: 2000, y: 2000 })
    const moved = findFreeSpot(boxes, { x: 190, y: 260 }) // on top of BFS
    expect(clear(moved)).toBe(true)
    expect(Math.hypot(moved.x - 190, moved.y - 260)).toBeLessThan(260)
    expect(findFreeSpot([], { x: 10.4, y: 20.6 })).toEqual({ x: 10, y: 21 })
  })
})
