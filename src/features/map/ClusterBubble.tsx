// src/features/map/ClusterBubble.tsx — a collapsed unit (R8): one bubble at the centroid of its concepts. It reads as a
// small stack of cards so it is obviously "more inside"; Enter or a click opens it, a drag moves every member.
import { memo, useCallback, useRef } from 'react'
import { BUBBLE_H, BUBBLE_R } from '@/lib/graph/geometry'
import type { Id } from '@/lib/model/types'
import { useAppStore } from '@/lib/store'
import { selectView } from '@/lib/store/view'
import type { SceneRegistry } from '@/features/map/registry'
import { MAP_TEXT } from '@/features/map/strings'

export interface ClusterBubbleProps {
  bubbleKey: string
  unitId: Id
  name: string
  /** The name as drawn (truncated to the bubble width); `name` stays whole for the accessible label. */
  title: string
  /** Comma-joined member ids (a primitive, so memo holds across scenes). */
  members: string
  x: number
  y: number
  /** Unscaled width; the body is drawn at `scale`. */
  w: number
  scale: number
  bright: boolean
  tabIndex: 0 | -1
  enter: boolean
  registry: SceneRegistry
}

export const ClusterBubble = memo(function ClusterBubble(p: ClusterBubbleProps) {
  const { registry, bubbleKey } = p
  const ids = p.members ? p.members.split(',') : []
  const files = useAppStore((s) => {
    const view = selectView(s)
    const seen = new Set<string>()
    for (const id of p.members.split(',')) for (const f of view.filesByConcept.get(id) ?? []) seen.add(f.path)
    return seen.size
  })
  const own = useRef<SVGGElement | null>(null)
  const ref = useCallback(
    (el: SVGGElement | null) => {
      if (el) registry.nodes.set(bubbleKey, el)
      else if (registry.nodes.get(bubbleKey) === own.current) registry.nodes.delete(bubbleKey)
      own.current = el
    },
    [registry, bubbleKey],
  )
  const w = p.w,
    h = BUBBLE_H,
    r = BUBBLE_R
  return (
    <g
      ref={ref}
      className="map-bubble"
      transform={`translate(${p.x} ${p.y})`}
      role="button"
      tabIndex={p.tabIndex}
      aria-expanded="false"
      aria-label={MAP_TEXT.bubble(p.name, ids.length, files)}
      data-map-key={bubbleKey}
      data-cluster-unit={p.unitId}
      data-state={p.bright ? 'default' : 'dim'}
      data-enter={p.enter ? 'true' : undefined}
      onAnimationEnd={(e) => {
        if (e.animationName === 'map-bubble-in') e.currentTarget.removeAttribute('data-enter')
      }}
    >
      <g className="map-bubble-body" transform={p.scale === 1 ? undefined : `scale(${p.scale})`}>
        <rect
          className="map-focus-ring"
          x={-w / 2 - 4}
          y={-h / 2 - 4}
          width={w + 8}
          height={h + 8}
          rx={r + 4}
        />
        <rect className="map-bubble-card" x={-w / 2 + 12} y={-h / 2 - 8} width={w - 24} height={h} rx={r} />
        <rect className="map-bubble-card" x={-w / 2 + 6} y={-h / 2 - 4} width={w - 12} height={h} rx={r} />
        <rect className="map-bubble-box" x={-w / 2} y={-h / 2} width={w} height={h} rx={r} />
        <text className="map-bubble-title" x={-w / 2 + 22} y={-3}>
          {p.title}
        </text>
        <text className="map-bubble-sub" x={-w / 2 + 22} y={17}>
          {MAP_TEXT.bubbleSub(ids.length, files)}
        </text>
        <g transform={`translate(${w / 2 - 26} 0)`} aria-hidden="true">
          <circle r={11} className="map-bubble-disc" />
          <path d="M-4.5 0H4.5M0 -4.5V4.5" className="map-bubble-plus" />
        </g>
      </g>
    </g>
  )
})
