import { memo, useMemo } from 'react'
import { layoutThumbnail, THUMB_H, THUMB_W } from '@/features/home/thumbnailLayout'
import type { Id } from '@/lib/model/types'
import { useHierarchy, useMapConcepts, useMapEdges, useMapUnits } from '@/lib/store/hooks'
import { cn } from '@/lib/utils'

export interface MapThumbnailProps {
  mapId: Id
  className?: string
}

/**
 * The map card's picture: the map's real concepts where the student placed them (plan 60 §6.1). Decorative — the card
 * link names the map — so the SVG is aria-hidden. Static SVG primitives only; no filters, no animation.
 */
export const MapThumbnail = memo(function MapThumbnail({ mapId, className }: MapThumbnailProps) {
  const concepts = useMapConcepts(mapId)
  const edges = useMapEdges(mapId)
  const units = useMapUnits(mapId)
  const hierarchy = useHierarchy(mapId)
  const layout = useMemo(
    () => layoutThumbnail({ concepts, edges, units, hierarchy }),
    [concepts, edges, units, hierarchy],
  )
  const empty = layout.boxes.length === 0 && layout.bubbles.length === 0

  return (
    <div
      data-slot="map-thumbnail"
      className={cn('relative h-37 overflow-hidden border-b border-line paper-dots', className)}
    >
      <svg
        viewBox={`0 0 ${THUMB_W} ${THUMB_H}`}
        preserveAspectRatio="xMidYMid meet"
        className="absolute inset-0 size-full"
        aria-hidden="true"
        focusable="false"
      >
        <g className="stroke-mist-300" strokeWidth={1} fill="none">
          {layout.lines.map((l) => (
            <line key={l.id} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} vectorEffect="non-scaling-stroke" />
          ))}
        </g>
        {layout.bubbles.map((b) => (
          <circle
            key={b.id}
            cx={b.x}
            cy={b.y}
            r={b.r}
            className="fill-blue-50 stroke-blue-500"
            strokeWidth={1.25}
            strokeDasharray="3 2.5"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {layout.boxes.map((b) => (
          <rect
            key={b.id}
            x={b.x - b.w / 2}
            y={b.y - b.h / 2}
            width={b.w}
            height={b.h}
            rx={b.h / 2}
            className={b.root ? 'fill-blue-500 stroke-blue-500' : 'fill-surface stroke-mist-300'}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {empty && (
          <rect
            x={THUMB_W / 2 - 18}
            y={THUMB_H / 2 - 6}
            width={36}
            height={12}
            rx={6}
            className="fill-none stroke-mist-400"
            strokeDasharray="3 3"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      {empty && (
        <span className="absolute inset-x-0 bottom-4 text-center text-xs text-ink-muted">
          No concepts yet
        </span>
      )}
    </div>
  )
})
