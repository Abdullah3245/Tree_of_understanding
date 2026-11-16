// src/features/map/MapNode.tsx — one concept on the map: the positioned <g> carrying the D7 contract, with the single
// node renderer (ConceptNodeShape, D8) inside. Memoised on primitive props; the file count and the drop highlight are
// read here so a link or a drag-over re-renders exactly one node.
import { memo, useCallback, useRef, type CSSProperties } from 'react'
import { ConceptNodeShape, type ConceptNodeState } from '@/components/ui/concept-node'
import { NODE_H, NODE_R } from '@/lib/graph/geometry'
import type { Id } from '@/lib/model/types'
import { selectView, useAppStore } from '@/lib/store'
import type { SceneRegistry } from '@/features/map/registry'
import { MAP_TEXT } from '@/features/map/strings'

export type NodeMode = 'normal' | 'link' | 'connect-first' | 'connect-second'
export type NodeFocus = 'default' | 'selected' | 'dim' | 'trail'
export type EnterAnim = 'create' | 'expand' | null

export interface MapNodeProps {
  id: Id
  name: string
  title: string
  x: number
  y: number
  w: number
  focus: NodeFocus
  mode: NodeMode
  /** Link mode: every file being linked already has this concept. */
  linked: boolean
  /** Connect mode: the concept the connection starts from. */
  origin: boolean
  tabIndex: 0 | -1
  degree: number
  enter: EnterAnim
  /** Expand animation: offset from the bubble centre to this node, in map units. */
  fx: number
  fy: number
  /** Motion delays in ms (plan 60 §3 / plan 30 §13): the expand stagger, the link-mode badge stagger (in x order) and
   *  the depth-change ripple (hop distance × 40). 0 = none. CSS reads them as custom properties. */
  enterDelay?: number
  badgeDelay?: number
  hopDelay?: number
  descId: string
  registry: SceneRegistry
}

function shapeState(
  focus: NodeFocus,
  mode: NodeMode,
  linked: boolean,
  drop: boolean,
  origin: boolean,
): ConceptNodeState {
  if (drop) return 'drop'
  if (mode === 'link') return linked ? 'linked' : 'target'
  if (mode === 'connect-second') return origin ? 'selected' : 'target'
  if (mode === 'connect-first') return 'target'
  if (focus === 'selected') return 'selected'
  if (focus === 'dim') return 'dimmed'
  return 'default'
}

export const MapNode = memo(function MapNode(p: MapNodeProps) {
  // Files that are still on disk: a missing one is listed as "Not found" in the panel, not counted on the node.
  const count = useAppStore((s) => {
    let n = 0
    for (const f of selectView(s).filesByConcept.get(p.id) ?? []) if (!f.missing) n++
    return n
  })
  const drop = useAppStore((s) => s.dropTarget?.kind === 'concept' && s.dropTarget.id === p.id)
  const { registry, id } = p
  const own = useRef<SVGGElement | null>(null)
  const ref = useCallback(
    (el: SVGGElement | null) => {
      if (el) registry.nodes.set(id, el)
      else if (registry.nodes.get(id) === own.current) registry.nodes.delete(id)
      own.current = el
    },
    [registry, id],
  )
  const state = shapeState(p.focus, p.mode, p.linked, drop, p.origin)
  const dimmed = p.mode === 'normal' && p.focus === 'dim'
  const label =
    p.mode === 'link'
      ? p.linked
        ? MAP_TEXT.alreadyLinkedNode(p.name)
        : MAP_TEXT.linkNode(p.name)
      : p.mode === 'connect-first'
        ? MAP_TEXT.connectFirst(p.name)
        : p.mode === 'connect-second' && !p.origin
          ? MAP_TEXT.connectSecond(p.name)
          : MAP_TEXT.focusNode(p.name)
  const showConnector = p.mode === 'normal'
  const halfW = p.w / 2
  const vars: Record<string, string> = {}
  if (p.enter === 'expand') {
    vars['--fx'] = `${p.fx}px`
    vars['--fy'] = `${p.fy}px`
    if (p.enterDelay) vars['--enter-delay'] = `${p.enterDelay}ms`
  }
  if (p.badgeDelay) vars['--badge-delay'] = `${p.badgeDelay}ms`
  if (p.hopDelay) vars['--hop-delay'] = `${p.hopDelay}ms`
  const style = Object.keys(vars).length > 0 ? (vars as CSSProperties) : undefined

  return (
    <g
      ref={ref}
      className="map-node"
      transform={`translate(${p.x} ${p.y})`}
      role="button"
      tabIndex={p.tabIndex}
      aria-label={label}
      aria-describedby={p.descId}
      aria-pressed={p.mode === 'normal' ? p.focus === 'selected' : undefined}
      aria-disabled={p.mode === 'link' && p.linked ? true : undefined}
      data-map-key={p.id}
      data-concept-id={p.id}
      data-concept-name={p.name}
      data-dimmed={dimmed ? 'true' : 'false'}
      data-selected={p.focus === 'selected' ? 'true' : 'false'}
      data-drop-target={drop ? 'true' : 'false'}
      data-state={state}
      data-trail={p.mode === 'normal' && p.focus === 'trail' ? 'true' : undefined}
      data-mode={p.mode}
      data-enter={p.enter ?? undefined}
      style={style}
      onAnimationEnd={(e) => {
        if (e.animationName.startsWith('map-node-')) e.currentTarget.removeAttribute('data-enter')
      }}
    >
      <desc id={p.descId}>{MAP_TEXT.nodeDescription(count, p.degree)}</desc>
      {p.title !== p.name && <title>{p.name}</title>}
      {/* Focus ring and link pulse live outside the shape so neither needs a render to show. */}
      <rect
        className="map-focus-ring"
        x={-halfW - 4}
        y={-NODE_H / 2 - 4}
        width={p.w + 8}
        height={NODE_H + 8}
        rx={NODE_R + 4}
        aria-hidden="true"
      />
      <ConceptNodeShape title={p.title} fileCount={count} width={p.w} state={state} />
      <rect
        className="map-pulse"
        x={-halfW}
        y={-NODE_H / 2}
        width={p.w}
        height={NODE_H}
        rx={NODE_R}
        aria-hidden="true"
      />
      {showConnector && (
        <g
          className="map-connector"
          data-connector="true"
          transform={`translate(${halfW} 0)`}
          aria-hidden="true"
        >
          <circle r={12} className="map-connector-hit" />
          <circle r={8} className="map-connector-knob" />
          <path d="M-3.5 0H3.5M0 -3.5V3.5" className="map-connector-plus" />
        </g>
      )}
    </g>
  )
})
