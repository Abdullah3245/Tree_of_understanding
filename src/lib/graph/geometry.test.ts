import {
  ARROW_LEN,
  NODE_H,
  NODE_MAX_W,
  NODE_MIN_W,
  NODE_R,
  PILL_H,
  TIP_GAP,
  boundsOf,
  cubicAt,
  edgeGeometry,
  insideRoundRect,
  nearestInDirection,
  nodeWidth,
  placeLabels,
  readingOrder,
  relationGeometry,
  truncateToWidth,
  type NodeBox,
} from '@/lib/graph/geometry'
import { M_FIFTY, scaleDataset } from '@/lib/sample/datasets/scale'
import { M_ALGORITHMS, buildStarterMaps } from '@/lib/sample/starter'

const box = (id: string, x: number, y: number, w = 140): NodeBox => ({ id, x, y, w, h: NODE_H, r: NODE_R })
const numbers = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
const starter = buildStarterMaps()
const algo = starter.concepts.filter((c) => c.mapId === M_ALGORITHMS).map((c) => box(c.id, c.x, c.y))

describe('node and label sizes', () => {
  it('node width follows the title and is clamped', () => {
    expect(nodeWidth(20)).toBe(NODE_MIN_W)
    expect(nodeWidth(100.2)).toBe(157)
    expect(nodeWidth(400)).toBe(NODE_MAX_W)
  })
  it('long titles are cut with an ellipsis that fits', () => {
    const measure = (s: string) => s.length * 8
    expect(truncateToWidth('Dijkstra', 164, measure)).toBe('Dijkstra')
    const cut = truncateToWidth('Human–Computer Interaction and Design', 164, measure)
    expect(cut.endsWith('…')).toBe(true)
    expect(measure(cut)).toBeLessThanOrEqual(164)
    expect(cut.length).toBeGreaterThan(15)
  })
})

describe('insideRoundRect', () => {
  const b = box('a', 0, 0, 120)
  it('knows the rounded corners', () => {
    expect(insideRoundRect(0, 0, b)).toBe(true)
    expect(insideRoundRect(59, 0, b)).toBe(true)
    expect(insideRoundRect(61, 0, b)).toBe(false)
    expect(insideRoundRect(59, 27, b)).toBe(false) // inside the bounding box, outside the corner arc
    expect(insideRoundRect(59, 27, b, 6)).toBe(true)
  })
})

describe('edgeGeometry', () => {
  it('starts on the border of the source and stops an arrowhead short of the target', () => {
    const a = box('a', 0, 0),
      b = box('b', 0, 300)
    const g = edgeGeometry(a, b)!
    expect(g.d).toMatch(/^M[-\d. ]+C[-\d. ]+$/)
    const [x0, y0] = numbers(g.d)
    expect(x0).toBeCloseTo(0, 0)
    expect(y0).toBeCloseTo(NODE_H / 2 + 1, 0) // 1 px outside the source
    const end = cubicAt(g.curve, 1)
    expect(end.y).toBeCloseTo(300 - NODE_H / 2 - TIP_GAP - ARROW_LEN, 0)
    const tip = numbers(g.head).slice(0, 2)
    expect(tip[1]).toBeCloseTo(300 - NODE_H / 2 - TIP_GAP, 0)
    expect(insideRoundRect(tip[0]!, tip[1]!, b)).toBe(false)
    expect(g.tail).toBe('')
  })
  it('leaves vertically for stacked nodes, horizontally for side-by-side nodes, straight on the diagonal', () => {
    const down = edgeGeometry(box('a', 0, 0), box('b', 60, 400))!
    const start = cubicAt(down.curve, 0),
      afterStart = cubicAt(down.curve, 0.05)
    expect(Math.abs(afterStart.x - start.x)).toBeLessThan(Math.abs(afterStart.y - start.y) / 4)
    const across = edgeGeometry(box('a', 0, 0), box('b', 500, 40))!
    const s2 = cubicAt(across.curve, 0),
      a2 = cubicAt(across.curve, 0.05)
    expect(Math.abs(a2.y - s2.y)).toBeLessThan(Math.abs(a2.x - s2.x) / 4)
    const diagonal = edgeGeometry(box('a', 0, 0), box('b', 300, 300))!
    for (const t of [0.2, 0.5, 0.8]) {
      const p = cubicAt(diagonal.curve, t)
      expect(p.x).toBeCloseTo(p.y, 5)
    }
  })
  it('draws nothing for touching or overlapping boxes and can carry two arrowheads', () => {
    expect(edgeGeometry(box('a', 0, 0), box('b', 0, 0))).toBeNull()
    expect(edgeGeometry(box('a', 0, 0), box('b', 100, 10))).toBeNull()
    const both = edgeGeometry(box('a', 0, 0), box('b', 400, 0), { tail: true })!
    expect(both.head).not.toBe('')
    expect(both.tail).not.toBe('')
    const none = edgeGeometry(box('a', 0, 0), box('b', 400, 0), { head: false })!
    expect(none.head).toBe('')
  })
  it('a relation points its arrowhead into `from`, so it reads like the sentence "{to} — label — {from}"', () => {
    const parent = box('graph', 0, 0),
      child = box('bfs', 0, 300)
    const g = relationGeometry(parent, child)!
    const tip = numbers(g.head).slice(0, 2)
    // The tip sits just under the parent (Graph Theory), not above the child (BFS).
    expect(tip[1]).toBeCloseTo(NODE_H / 2 + TIP_GAP, 0)
    const [, y0] = numbers(g.d)
    expect(y0).toBeCloseTo(300 - NODE_H / 2 - 1, 0) // the line leaves the child
  })
  it('gives every one of the 80 edges of the 50-concept map a line and an arrowhead', () => {
    const index = scaleDataset.buildIndex([])
    const boxes = new Map(
      index.concepts.filter((c) => c.mapId === M_FIFTY).map((c) => [c.id, box(c.id, c.x, c.y, 130)]),
    )
    const edges = index.edges.filter((e) => e.mapId === M_FIFTY)
    const t0 = performance.now()
    const all = edges.map((e) => edgeGeometry(boxes.get(e.from)!, boxes.get(e.to)!))
    expect(performance.now() - t0).toBeLessThan(20)
    expect(all).toHaveLength(80)
    for (const g of all) {
      expect(g).not.toBeNull()
      expect(g!.head).not.toBe('')
      expect(numbers(g!.d).every(Number.isFinite)).toBe(true)
    }
  })
})

describe('placeLabels', () => {
  it('moves a pill off a node that sits on the middle of the edge', () => {
    const a = box('a', 0, 0),
      b = box('b', 0, 600),
      blocker = box('x', 0, 300)
    const g = edgeGeometry(a, b)!
    const at = placeLabels([{ id: 'e', curve: g.curve, w: 80 }], [a, b, blocker]).get('e')!
    expect(Math.abs(at.y - 300)).toBeGreaterThan((NODE_H + PILL_H) / 2)
  })
  it('keeps the pills of crossing edges apart and is deterministic', () => {
    const a = box('a', 0, 0),
      b = box('b', 600, 400),
      c = box('c', 600, 0),
      d = box('d', 0, 400)
    const edges = [
      { id: 'e1', curve: edgeGeometry(a, b)!.curve, w: 80 },
      { id: 'e2', curve: edgeGeometry(c, d)!.curve, w: 80 },
    ]
    const first = placeLabels(edges, [a, b, c, d])
    const p1 = first.get('e1')!,
      p2 = first.get('e2')!
    expect(Math.abs(p1.x - p2.x) >= 80 || Math.abs(p1.y - p2.y) >= PILL_H).toBe(true)
    expect([...placeLabels(edges, [a, b, c, d])]).toEqual([...first])
  })
  it('places 167 labels among 150 nodes in a few milliseconds', () => {
    const index = scaleDataset.buildIndex([])
    const concepts = index.concepts.filter((c) => c.mapId === 'm_scale')
    const boxes = new Map(concepts.map((c) => [c.id, box(c.id, c.x, c.y, 180)]))
    const edges = index.edges
      .filter((e) => e.mapId === 'm_scale')
      .map((e) => ({ id: e.id, curve: edgeGeometry(boxes.get(e.from)!, boxes.get(e.to)!)!.curve, w: 80 }))
    const t0 = performance.now()
    const placed = placeLabels(edges, [...boxes.values()])
    expect(performance.now() - t0).toBeLessThan(30)
    expect(placed.size).toBe(167)
  })
})

describe('keyboard direction search and reading order', () => {
  it('finds the nearest concept in the direction of the arrow', () => {
    expect(nearestInDirection(algo, 'c_bfs', 'right')).toBe('c_dfs')
    expect(nearestInDirection(algo, 'c_dfs', 'left')).toBe('c_bfs')
    expect(nearestInDirection(algo, 'c_graph', 'down')).toBe('c_shortest')
    expect(nearestInDirection(algo, 'c_shortest', 'up')).toBe('c_graph')
    expect(nearestInDirection(algo, 'c_bfs', 'down')).toBe('c_sorting') // 105 left, 160 down: inside the cone
    expect(nearestInDirection(algo, 'c_graph', 'up')).toBeNull()
    expect(nearestInDirection(algo, 'nope', 'up')).toBeNull()
  })
  it('reading order runs row by row', () => {
    expect(readingOrder(algo)).toEqual([
      'c_graph',
      'c_bfs',
      'c_dfs',
      'c_sorting',
      'c_shortest',
      'c_greedy',
      'c_bellman',
      'c_dijkstra',
    ])
  })
  it('boundsOf covers every box', () => {
    expect(boundsOf([])).toBeNull()
    expect(boundsOf([box('a', 0, 0, 100), box('b', 200, 100, 100)])).toEqual({
      minX: -50,
      minY: -28,
      maxX: 250,
      maxY: 128,
    })
  })
})
