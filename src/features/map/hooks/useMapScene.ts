// src/features/map/hooks/useMapScene.ts — everything the map draws, derived from the document in one memo chain
// (plan 30 §3). Each step is keyed on the identity of the step before it, so a focus change recomputes nothing here.
import { useEffect, useMemo, useRef } from 'react'
import { buildScene, isAggKey, type Scene } from '@/lib/graph/clusters'
import { buildGraph, type MapGraph } from '@/lib/graph/focus'
import {
  NODE_TEXT_MAX,
  bubbleWidth,
  relationGeometry,
  nodeWidth,
  pillWidth,
  placeLabels,
  groupedReadingOrder,
  truncateToWidth,
} from '@/lib/graph/geometry'
import { buildHierarchy } from '@/lib/graph/hierarchy'
import { layoutMap, needsLayout } from '@/lib/graph/layout'
import type { Concept, Hierarchy, Id } from '@/lib/model/types'
import { useAppStore } from '@/lib/store'
import { useHierarchy, useMapConcepts, useMapEdges, useMapUnits } from '@/lib/store/hooks'
import { measure, useFontEpoch } from '@/features/map/measure'
import { useMapUi } from '@/features/map/mapUiStore'
import type { PlacedEdge } from '@/features/map/registry'

export const PILL_TEXT_MAX = 140

export interface MapScene {
  concepts: Concept[]
  scene: Scene
  geo: Map<string, PlacedEdge>
  graph: MapGraph
  hierarchy: Hierarchy
  /** Box keys (concepts and bubbles) in reading order: the Tab order of link and connect mode. */
  order: string[]
  widths: Map<Id, number>
  titles: Map<Id, string>
  /** Box key → scene edge keys touching it. */
  incident: Map<string, string[]>
  /** Concept id → number of distinct neighbours. */
  degree: Map<Id, number>
}

/** Geometry of every scene edge plus its label pill, pills placed clear of every box. */
export function placeEdges(scene: Scene): Map<string, PlacedEdge> {
  const drawn: Array<{ id: string; curve: PlacedEdge['curve']; w: number }> = []
  const raw = new Map<string, Omit<PlacedEdge, 'pill'>>()
  const all = [...scene.boxes.values()]
  for (const e of scene.edges) {
    const a = scene.boxes.get(e.a),
      b = scene.boxes.get(e.b)
    if (!a || !b) continue
    // Lines to and from cluster bubbles route around the boxes between them (bubbles are large and often in line).
    const avoid = isAggKey(e.key) ? all : undefined
    const g = relationGeometry(a, b, { head: e.head, tail: e.tail, avoid })
    if (!g) continue
    const full = measure.label(e.label)
    const label = full > PILL_TEXT_MAX ? truncateToWidth(e.label, PILL_TEXT_MAX, measure.label) : e.label
    const pillW = pillWidth(Math.min(full, PILL_TEXT_MAX))
    raw.set(e.key, { ...g, pillW, label, fullLabel: e.label })
    drawn.push({ id: e.key, curve: g.curve, w: pillW })
  }
  const pills = placeLabels(drawn, [...scene.boxes.values()])
  const out = new Map<string, PlacedEdge>()
  for (const [key, g] of raw) out.set(key, { ...g, pill: pills.get(key)! })
  return out
}

export function useMapScene(mapId: Id): MapScene {
  const concepts = useMapConcepts(mapId)
  const edges = useMapEdges(mapId)
  const units = useMapUnits(mapId)
  const storedHierarchy = useHierarchy(mapId)
  const bubbleScale = useMapUi((s) => s.bubbleScale)
  const fontEpoch = useFontEpoch()

  const hierarchy = useMemo(
    () => storedHierarchy ?? buildHierarchy(concepts, edges),
    [storedHierarchy, concepts, edges],
  )

  const sizes = useMemo(() => {
    void fontEpoch // re-measure once the web font is in
    const widths = new Map<Id, number>()
    const titles = new Map<Id, string>()
    for (const c of concepts) {
      const title = truncateToWidth(c.name, NODE_TEXT_MAX, measure.title)
      titles.set(c.id, title)
      widths.set(c.id, nodeWidth(measure.title(title)))
    }
    return { widths, titles }
  }, [concepts, fontEpoch])

  const scene = useMemo(
    () =>
      buildScene({
        concepts,
        edges,
        units,
        conceptWidth: (c) => sizes.widths.get(c.id) ?? nodeWidth(0),
        bubbleWidth: (u) => bubbleWidth(measure.bubble(u.name)),
        bubbleScale,
      }),
    [concepts, edges, units, sizes, bubbleScale],
  )

  const geo = useMemo(() => placeEdges(scene), [scene])
  const graph = useMemo(() => buildGraph(concepts, edges, hierarchy), [concepts, edges, hierarchy])

  const derived = useMemo(() => {
    const unitOf = new Map<string, string>()
    for (const c of scene.concepts) if (c.unitId) unitOf.set(c.id, c.unitId)
    for (const b of scene.bubbles) unitOf.set(b.key, b.unitId)
    const order = groupedReadingOrder([...scene.boxes.values()], (id) => unitOf.get(id))
    const incident = new Map<string, string[]>()
    for (const e of scene.edges) {
      for (const k of [e.a, e.b]) {
        const list = incident.get(k)
        if (list) list.push(e.key)
        else incident.set(k, [e.key])
      }
    }
    return { order, incident }
  }, [scene])

  const degree = useMemo(() => {
    const out = new Map<Id, number>()
    for (const [id, list] of graph.neighbours) out.set(id, list.length)
    return out
  }, [graph])

  // Maps that arrive without positions (an imported .tou): lay them out once, as housekeeping (no undo step).
  const laidOut = useRef<Id | null>(null)
  useEffect(() => {
    if (laidOut.current === mapId || !needsLayout(concepts)) return
    laidOut.current = mapId
    const s = useAppStore.getState()
    if (s.readOnly) return
    const at = layoutMap({ concepts, edges, units, widthOf: (c) => sizes.widths.get(c.id) ?? 160 })
    s.maintain((d) => {
      for (const c of d.concepts) {
        const p = at.get(c.id)
        if (p) {
          c.x = p.x
          c.y = p.y
        }
      }
    })
  }, [mapId, concepts, edges, units, sizes])

  return {
    concepts,
    scene,
    geo,
    graph,
    hierarchy,
    order: derived.order,
    widths: sizes.widths,
    titles: sizes.titles,
    incident: derived.incident,
    degree,
  }
}
