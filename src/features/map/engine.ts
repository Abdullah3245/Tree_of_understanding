// src/features/map/engine.ts — the imperative core shared by the gesture, keyboard and drop hooks: hit testing by
// geometry (D10), live edge updates while a box moves, and the revert rule (restore the last rendered geometry).
import type { RefObject } from 'react'
import { cubicAt, insideRoundRect, relationGeometry, type NodeBox, type Point } from '@/lib/graph/geometry'
import { isAggKey, isBubbleKey, type SceneEdge } from '@/lib/graph/clusters'
import type { Id } from '@/lib/model/types'
import type { MapScene } from '@/features/map/hooks/useMapScene'
import type { ViewportController } from '@/features/map/hooks/useViewport'
import { writeEdge, writeNode, type SceneRegistry } from '@/features/map/registry'

export interface MapActions {
  /** Click / Enter on a node or bubble: select, link (link mode), pick (connect mode) or expand (bubble). */
  activate(key: string): void
  /** Click / Enter on an edge pill. */
  openEdge(edgeKey: string, anchor: Point): void
  select(id: Id | null): void
  /** Background click: clear selection, leave connect mode, close popovers. */
  clearAll(): void
  createAt(p: Point): void
  rename(id: Id): void
  startConnectFrom(id: Id): void
  proposeEdge(from: Id, to: Id, anchor: Point): void
  commitMove(id: Id, p: Point): void
  commitBubbleMove(unitKey: string, delta: Point): void
}

export interface MapEngine {
  vp: ViewportController
  registry: SceneRegistry
  scene: { readonly current: MapScene }
  stageRef: RefObject<HTMLDivElement | null>
  svgRef: RefObject<SVGSVGElement | null>
  rubberRef: RefObject<SVGPathElement | null>
  actions: { readonly current: MapActions }
}

/** Sets or clears a data-* flag on the map's <svg> (data-gesture, data-file-drag). */
export function setSvgFlag(engine: MapEngine, name: 'gesture' | 'fileDrag', value: string | null): void {
  const svg = engine.svgRef.current
  if (!svg) return
  if (value === null) delete svg.dataset[name]
  else svg.dataset[name] = value
}

/** Draws (or hides, with null) the connect rubber band in map units. */
export function setRubber(engine: MapEngine, from: Point | null, to?: Point): void {
  const path = engine.rubberRef.current
  if (!path) return
  if (!from || !to) {
    path.setAttribute('d', '')
    path.style.visibility = 'hidden'
    return
  }
  path.setAttribute('d', `M${from.x} ${from.y}L${to.x} ${to.y}`)
  path.style.visibility = 'visible'
}

/** Marks the scene edges incident to a hovered box (or none). */
export function setEdgeHover(engine: MapEngine, key: string | null): void {
  const touching = new Set(key ? (engine.scene.current.incident.get(key) ?? []) : [])
  for (const [ek, parts] of engine.registry.edges) {
    if (touching.has(ek)) parts.g.dataset.hover = 'true'
    else delete parts.g.dataset.hover
  }
}

/** The topmost box under a map point (concepts drawn after bubbles win), optionally only concepts. */
export function boxAt(
  scene: MapScene,
  p: Point,
  o: { conceptsOnly?: boolean; except?: string; grow?: number } = {},
): string | null {
  let hit: string | null = null
  for (const [key, box] of scene.scene.boxes) {
    if (key === o.except) continue
    if (o.conceptsOnly && isBubbleKey(key)) continue
    if (insideRoundRect(p.x, p.y, box, o.grow ?? 0)) {
      hit = key
      if (!isBubbleKey(key)) break
    }
  }
  return hit
}

export function edgeIndex(scene: MapScene): Map<string, SceneEdge> {
  return new Map(scene.scene.edges.map((e) => [e.key, e]))
}

/** Live update of the edges touching the moved boxes (pills ride the curve midpoint until the commit). */
export function updateIncident(
  engine: MapEngine,
  moved: ReadonlyMap<string, NodeBox>,
  edges: Map<string, SceneEdge>,
): void {
  const scene = engine.scene.current
  const done = new Set<string>()
  for (const key of moved.keys()) {
    for (const ek of scene.incident.get(key) ?? []) {
      if (done.has(ek)) continue
      done.add(ek)
      const e = edges.get(ek)
      const parts = engine.registry.edges.get(ek)
      if (!e || !parts) continue
      const a = moved.get(e.a) ?? scene.scene.boxes.get(e.a)
      const b = moved.get(e.b) ?? scene.scene.boxes.get(e.b)
      if (!a || !b) continue
      const avoid = isAggKey(ek)
        ? [...scene.scene.boxes.values()].map((o) => moved.get(o.id) ?? o)
        : undefined
      const g = relationGeometry(a, b, { head: e.head, tail: e.tail, avoid })
      const pill = g ? cubicAt(g.curve, 0.5) : (scene.geo.get(ek)?.pill ?? { x: 0, y: 0 })
      writeEdge(parts, g, { x: Math.round(pill.x), y: Math.round(pill.y) })
    }
  }
}

/** The revert rule: write the last rendered position of these boxes and their edges back into the DOM. */
export function restoreGeometry(engine: MapEngine, keys: Iterable<string>): void {
  const scene = engine.scene.current
  for (const key of keys) {
    const box = scene.scene.boxes.get(key)
    if (box) writeNode(engine.registry.nodes.get(key), box)
    for (const ek of scene.incident.get(key) ?? []) {
      const parts = engine.registry.edges.get(ek)
      const g = scene.geo.get(ek)
      if (parts && g) writeEdge(parts, g, g.pill)
    }
  }
}

/** Every edge, recomputed from overridden positions (tidy layout glide). */
export function writeAll(engine: MapEngine, at: (key: string) => Point | undefined): void {
  const scene = engine.scene.current
  const moved = new Map<string, NodeBox>()
  for (const [key, box] of scene.scene.boxes) {
    const p = at(key)
    if (!p) continue
    moved.set(key, { ...box, x: p.x, y: p.y })
    writeNode(engine.registry.nodes.get(key), p)
  }
  updateIncident(engine, moved, edgeIndex(scene))
}
