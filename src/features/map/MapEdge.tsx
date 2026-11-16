// src/features/map/MapEdge.tsx — one connection: a wide transparent hit path, the visible line, an arrowhead PATH at
// `from` (D7: [data-edge-head], no marker-end; the arrow reads like the sentence "BFS —part of→ Graph Theory") and a
// label pill. Drawn before the nodes so lines pass under them.
import { memo, useLayoutEffect, useRef } from 'react'
import { PILL_H, PILL_R } from '@/lib/graph/geometry'
import type { SceneRegistry } from '@/features/map/registry'

export type EdgeFocus = 'default' | 'dim' | 'trail'

export interface MapEdgeProps {
  edgeKey: string
  d: string
  head: string
  tail: string
  pillX: number
  pillY: number
  pillW: number
  label: string
  fullLabel: string
  focus: EdgeFocus
  agg: boolean
  tabIndex: 0 | -1
  ariaLabel: string
  /** Entrance (plan 30 §13): a new connection draws itself; one revealed by opening a cluster fades in. */
  enter: 'draw' | 'fade' | null
  /** Depth-change ripple delay in ms (plan 60 §3); 0 = none. */
  hopDelay?: number
  registry: SceneRegistry
}

export const MapEdge = memo(function MapEdge(p: MapEdgeProps) {
  const { registry, edgeKey } = p
  const g = useRef<SVGGElement | null>(null)
  const line = useRef<SVGPathElement | null>(null)
  const hit = useRef<SVGPathElement | null>(null)
  const head = useRef<SVGPathElement | null>(null)
  const tail = useRef<SVGPathElement | null>(null)
  const pill = useRef<SVGGElement | null>(null)
  // Parts can come and go between renders (an arrowhead appears when boxes move apart): re-register every commit.
  useLayoutEffect(() => {
    if (!g.current) return
    registry.edges.set(edgeKey, {
      g: g.current,
      line: line.current,
      hit: hit.current,
      head: head.current,
      tail: tail.current,
      pill: pill.current,
    })
    if (pill.current) registry.pills.set(edgeKey, pill.current)
  })
  useLayoutEffect(() => {
    const mine = g.current
    return () => {
      if (registry.edges.get(edgeKey)?.g === mine) {
        registry.edges.delete(edgeKey)
        registry.pills.delete(edgeKey)
      }
    }
  }, [registry, edgeKey])
  const halfW = p.pillW / 2

  return (
    <g
      ref={g}
      className="map-edge"
      data-edge-id={p.edgeKey}
      data-edge-key={p.edgeKey}
      data-state={p.focus}
      data-agg={p.agg ? 'true' : undefined}
      data-enter={p.enter ?? undefined}
      style={p.hopDelay ? { transitionDelay: `${p.hopDelay}ms` } : undefined}
      onAnimationEnd={(e) => {
        const own = e.target === e.currentTarget
        if (e.animationName === 'map-edge-draw' || (own && e.animationName === 'map-fade-in'))
          e.currentTarget.removeAttribute('data-enter')
      }}
    >
      <path ref={hit} className="map-edge-hit" d={p.d} />
      <path ref={line} className="map-edge-line" d={p.d} pathLength={p.enter === 'draw' ? 1 : undefined} />
      {p.head && <path ref={head} className="map-edge-head" data-edge-head="true" d={p.head} />}
      {p.tail && <path ref={tail} className="map-edge-head" data-edge-tail="true" d={p.tail} />}
      <g
        ref={pill}
        className="map-pill"
        transform={`translate(${p.pillX} ${p.pillY})`}
        role="button"
        tabIndex={p.tabIndex}
        aria-label={p.ariaLabel}
        data-edge-label={p.fullLabel}
      >
        {p.label !== p.fullLabel && <title>{p.fullLabel}</title>}
        {/* Scaled by --text-boost below 100 % so the 12 px label still reads at 12 px on screen. */}
        <g className="map-pill-inner">
          <rect
            className="map-pill-ring"
            x={-halfW - 3}
            y={-PILL_H / 2 - 3}
            width={p.pillW + 6}
            height={PILL_H + 6}
            rx={PILL_R + 3}
          />
          <rect
            className="map-pill-body"
            x={-halfW}
            y={-PILL_H / 2}
            width={p.pillW}
            height={PILL_H}
            rx={PILL_R}
          />
          <text className="map-pill-text" y={4} textAnchor="middle">
            {p.label}
          </text>
        </g>
      </g>
    </g>
  )
})
