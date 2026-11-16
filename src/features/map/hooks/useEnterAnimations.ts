// src/features/map/hooks/useEnterAnimations.ts — which boxes and edges are new in this scene (plan 30 §13): a concept
// that just appeared animates in ('create'), one released from a cluster flies out of the bubble ('expand'), a new
// bubble settles in, a new edge draws itself. The first scene of a map animates nothing (no stagger on open).
import { useState } from 'react'
import { isBubbleKey, type Scene } from '@/lib/graph/clusters'
import type { Point } from '@/lib/graph/geometry'
import type { Id } from '@/lib/model/types'
import type { EnterAnim } from '@/features/map/MapNode'

export interface EnterPlan {
  nodes: Map<Id, { kind: Exclude<EnterAnim, null>; from: Point }>
  bubbles: Set<string>
  edges: Set<string>
}
const NONE: EnterPlan = { nodes: new Map(), bubbles: new Set(), edges: new Set() }

function diff(before: Scene, scene: Scene): EnterPlan {
  const nodes: EnterPlan['nodes'] = new Map()
  const bubbles = new Set<string>()
  const edges = new Set<string>()
  for (const key of scene.boxes.keys()) {
    if (before.boxes.has(key)) continue
    if (isBubbleKey(key)) {
      bubbles.add(key)
      continue
    }
    const wasIn = before.rep.get(key)
    const from = wasIn && isBubbleKey(wasIn) ? before.boxes.get(wasIn) : undefined
    const box = scene.boxes.get(key)!
    if (from) nodes.set(key, { kind: 'expand', from: { x: from.x - box.x, y: from.y - box.y } })
    else if (!wasIn) nodes.set(key, { kind: 'create', from: { x: 0, y: 0 } })
  }
  const had = new Set(before.edges.map((e) => e.key))
  for (const e of scene.edges) if (!had.has(e.key) && !e.key.startsWith('agg:')) edges.add(e.key)
  return { nodes, bubbles, edges }
}

/** Compares each new scene with the one rendered before it (React's "store information from previous renders"). */
export function useEnterAnimations(scene: Scene): EnterPlan {
  const [state, setState] = useState<{ scene: Scene; plan: EnterPlan }>({ scene, plan: NONE })
  if (state.scene !== scene) {
    const next = { scene, plan: diff(state.scene, scene) }
    setState(next)
    return next.plan
  }
  return state.plan
}
