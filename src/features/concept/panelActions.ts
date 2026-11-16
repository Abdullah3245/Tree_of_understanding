// src/features/concept/panelActions.ts — actions the side panels start that need a little arithmetic or I/O first.
import { useMapUi } from '@/features/map'
import { NODE_H } from '@/lib/graph/geometry'
import { findFreeSpot } from '@/lib/graph/layout'
import type { Id } from '@/lib/model/types'
import { selectView, useAppStore } from '@/lib/store'

/** Opens the map's name editor for a new concept at a free spot near the middle of the existing ones. */
export function addConceptOnMap(mapId: Id, connectFrom: Id | null = null): void {
  const concepts = selectView(useAppStore.getState()).conceptsByMap.get(mapId) ?? []
  const from = connectFrom ? concepts.find((c) => c.id === connectFrom) : undefined
  const near = from
    ? { x: from.x, y: from.y + NODE_H * 2 }
    : concepts.length
      ? {
          x: Math.round(concepts.reduce((s, c) => s + c.x, 0) / concepts.length),
          y: Math.round(concepts.reduce((s, c) => s + c.y, 0) / concepts.length),
        }
      : { x: 0, y: 0 }
  const spot = findFreeSpot(
    concepts.map((c) => ({ id: c.id, x: c.x, y: c.y, w: 180, h: NODE_H, r: 16 })),
    near,
  )
  useMapUi.getState().openEditor({ kind: 'create', x: spot.x, y: spot.y, connectFrom })
}
