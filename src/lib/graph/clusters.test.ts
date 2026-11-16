import { branchUnits, bubbleKey, buildScene, centroid, isBubbleKey, unitIdOfKey } from '@/lib/graph/clusters'
import { AVOID_GAP, BUBBLE_H, NODE_H, cubicAt, insideRoundRect, relationGeometry } from '@/lib/graph/geometry'
import { buildHierarchy } from '@/lib/graph/hierarchy'
import type { Concept, ConceptEdge, Unit } from '@/lib/model/types'
import { M_SCALE, scaleDataset } from '@/lib/sample/datasets/scale'
import { M_ALGORITHMS, buildStarterMaps } from '@/lib/sample/starter'

const widths = { conceptWidth: () => 160, bubbleWidth: () => 220 }
const index = scaleDataset.buildIndex([])
const scale = {
  concepts: index.concepts.filter((c) => c.mapId === M_SCALE),
  edges: index.edges.filter((e) => e.mapId === M_SCALE),
  units: index.units.filter((u) => u.mapId === M_SCALE),
}
const collapseAllBut = (keep: string): Unit[] => scale.units.map((u) => ({ ...u, collapsed: u.id !== keep }))

describe('buildScene', () => {
  it('draws every concept and edge when nothing is collapsed', () => {
    const s = buildScene({ ...scale, ...widths })
    expect(s.concepts).toHaveLength(150)
    expect(s.bubbles).toHaveLength(0)
    expect(s.edges).toHaveLength(167)
    expect(s.edges.every((e) => e.edgeIds.length === 1 && e.head && !e.tail && e.key === e.edgeIds[0])).toBe(
      true,
    )
    expect(s.boxes.size).toBe(150)
    expect(s.boxes.get('c_s0_0')).toMatchObject({ w: 160, h: NODE_H })
  })
  it('R8: collapsing all but one unit leaves 25 concepts, 5 bubbles and 32 lines', () => {
    const s = buildScene({ ...scale, units: collapseAllBut('u_s0'), ...widths })
    expect(s.concepts).toHaveLength(25)
    expect(s.concepts.every((c) => c.unitId === 'u_s0')).toBe(true)
    expect(s.bubbles.map((b) => b.unitId)).toEqual(['u_s1', 'u_s2', 'u_s3', 'u_s4', 'u_s5'])
    expect(s.bubbles.every((b) => b.conceptIds.length === 25)).toBe(true)
    expect(s.edges).toHaveLength(27 + 1 + 4) // inside unit 1 + unit 1 → bubble + four bubble → bubble
    expect(s.rep.get('c_s3_7')).toBe(bubbleKey('u_s3'))
    expect(s.rep.get('c_s0_7')).toBe('c_s0_7')
    const toBubble = s.edges.find((e) => e.a === 'c_s0_0' && e.b === bubbleKey('u_s1'))!
    expect(toBubble).toMatchObject({
      key: 'agg:c_s0_0|unit:u_s1',
      label: 'requires',
      head: true,
      tail: false,
    })
    expect(s.boxes.size).toBe(30)
  })
  it('puts a bubble at the centroid of its concepts', () => {
    const s = buildScene({ ...scale, units: collapseAllBut('u_s0'), ...widths })
    const members = scale.concepts.filter((c) => c.unitId === 'u_s4')
    const b = s.bubbles.find((x) => x.unitId === 'u_s4')!
    expect({ x: b.box.x, y: b.box.y }).toEqual(centroid(members))
    expect(b.box).toMatchObject({ w: 220, h: BUBBLE_H })
    expect(isBubbleKey(b.key)).toBe(true)
    expect(unitIdOfKey(b.key)).toBe('u_s4')
  })
  it('scales bubbles when zoomed out, but never beyond the room their concepts took', () => {
    const far = buildScene({ ...scale, units: collapseAllBut('u_s0'), ...widths, bubbleScale: 8 })
    const members = scale.concepts.filter((c) => c.unitId === 'u_s1')
    const room = Math.max(...members.map((c) => c.x)) - Math.min(...members.map((c) => c.x)) + 160
    expect(far.bubbles[0]!.scale).toBeCloseTo(Math.min(8, room / 220), 6) // 7.3: as wide as the unit was
    expect(far.bubbles[0]!.scale).toBeGreaterThan(6)
    expect(far.bubbles[0]!.box.w).toBeLessThanOrEqual(room + 0.001)
    const starter = buildStarterMaps()
    const algo = {
      concepts: starter.concepts.filter((c) => c.mapId === M_ALGORITHMS),
      edges: starter.edges.filter((e) => e.mapId === M_ALGORITHMS),
      units: starter.units.filter((u) => u.mapId === M_ALGORITHMS).map((u) => ({ ...u, collapsed: true })),
    }
    const small = buildScene({ ...algo, ...widths, bubbleScale: 8 })
    expect(small.concepts).toHaveLength(0)
    expect(small.bubbles).toHaveLength(3)
    for (const b of small.bubbles) expect(b.scale).toBeLessThan(4)
    expect(small.bubbles.every((b) => b.scale >= 1)).toBe(true)
  })
  it('R8: no line between bubbles runs through a third bubble on the Algorithms map', () => {
    const starter = buildStarterMaps()
    const units = starter.units.filter((u) => u.mapId === M_ALGORITHMS)
    const algo = {
      concepts: starter.concepts.filter((c) => c.mapId === M_ALGORITHMS),
      edges: starter.edges.filter((e) => e.mapId === M_ALGORITHMS),
    }
    // Every bubble collapsed, and each unit kept open in turn.
    const cases = [units.map((u) => ({ ...u, collapsed: true }))].concat(
      units.map((keep) => units.map((u) => ({ ...u, collapsed: u.id !== keep.id }))),
    )
    let checked = 0
    for (const us of cases) {
      const s = buildScene({ ...algo, units: us, ...widths })
      const all = [...s.boxes.values()]
      for (const e of s.edges.filter((x) => x.key.startsWith('agg:'))) {
        const a = s.boxes.get(e.a)!,
          b = s.boxes.get(e.b)!
        const g = relationGeometry(a, b, { head: e.head, tail: e.tail, avoid: all })
        if (!g) continue
        const others = s.bubbles.map((x) => x.box).filter((o) => o.id !== e.a && o.id !== e.b)
        for (let t = 0.05; t <= 0.95; t += 0.05) {
          const p = cubicAt(g.curve, t)
          for (const o of others) expect(insideRoundRect(p.x, p.y, o, AVOID_GAP / 2)).toBe(false)
        }
        checked++
      }
    }
    expect(checked).toBeGreaterThan(0)
  })
  it('merges parallel edges into one line, with two arrowheads when they run both ways', () => {
    const c = (id: string, x: number, unitId?: string): Concept => ({
      id,
      mapId: 'm',
      name: id,
      description: '',
      x,
      y: 0,
      ...(unitId ? { unitId } : {}),
    })
    const e = (id: string, from: string, to: string, label = 'part of'): ConceptEdge => ({
      id,
      mapId: 'm',
      from,
      to,
      label,
    })
    const concepts = [c('a', 0), c('b', 500, 'u1'), c('d', 700, 'u1'), c('f', 900, 'u1')]
    const edges = [e('e1', 'a', 'b', 'requires'), e('e2', 'd', 'a'), e('e3', 'a', 'f'), e('e4', 'b', 'd')]
    const units: Unit[] = [{ id: 'u1', mapId: 'm', name: 'Unit', collapsed: true }]
    const s = buildScene({ concepts, edges, units, ...widths })
    expect(s.edges).toHaveLength(1) // e4 is inside the unit
    expect(s.edges[0]).toEqual({
      key: 'agg:a|unit:u1',
      a: 'a',
      b: 'unit:u1',
      label: '3 links',
      edgeIds: ['e1', 'e2', 'e3'],
      head: true,
      tail: true,
    })
    const one = buildScene({ concepts, edges: [edges[0]!], units, ...widths })
    expect(one.edges[0]).toMatchObject({ label: 'requires', tail: false })
  })
  it('ignores a collapsed unit without concepts and edges to unknown concepts', () => {
    const s = buildScene({
      concepts: [{ id: 'a', mapId: 'm', name: 'a', description: '', x: 0, y: 0 }],
      edges: [{ id: 'e', mapId: 'm', from: 'a', to: 'ghost', label: 'x' }],
      units: [{ id: 'u', mapId: 'm', name: 'Empty', collapsed: true }],
      ...widths,
    })
    expect(s.bubbles).toHaveLength(0)
    expect(s.edges).toHaveLength(0)
    expect(s.bounds).toEqual({ minX: -80, minY: -28, maxX: 80, maxY: 28 })
  })
  it('builds the 150-concept scene in well under a frame', () => {
    const t0 = performance.now()
    for (let i = 0; i < 20; i++) buildScene({ ...scale, units: collapseAllBut('u_s2'), ...widths })
    expect((performance.now() - t0) / 20).toBeLessThan(4)
  })
})

describe('branchUnits', () => {
  it('suggests one unit per branch below a root', () => {
    const starter = buildStarterMaps()
    const concepts = starter.concepts
      .filter((c) => c.mapId === M_ALGORITHMS)
      .map(({ unitId: _unitId, ...c }) => c)
    const edges = starter.edges.filter((e) => e.mapId === M_ALGORITHMS)
    const units = branchUnits(concepts, buildHierarchy(concepts, edges))
    expect(units).toEqual([{ name: 'BFS', conceptIds: ['c_bfs', 'c_shortest', 'c_bellman', 'c_dijkstra'] }])
  })
  it('leaves concepts that already have a unit alone', () => {
    const starter = buildStarterMaps()
    const concepts = starter.concepts.filter((c) => c.mapId === M_ALGORITHMS)
    const edges = starter.edges.filter((e) => e.mapId === M_ALGORITHMS)
    expect(branchUnits(concepts, buildHierarchy(concepts, edges))).toEqual([])
  })
})
