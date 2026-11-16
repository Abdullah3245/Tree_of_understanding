// src/features/map/registry.ts — the DOM elements the gestures write to imperatively (plan 30 §5). React renders them;
// gestures move them without a render; on commit React writes the same values, on cancel restoreGeometry() puts the
// last rendered values back (the revert rule).
import type { EdgeGeometry, Point } from '@/lib/graph/geometry'

export interface EdgeParts {
  g: SVGGElement
  line: SVGPathElement | null
  hit: SVGPathElement | null
  head: SVGPathElement | null
  tail: SVGPathElement | null
  pill: SVGGElement | null
}

export interface SceneRegistry {
  nodes: Map<string, SVGGElement> // concept id or bubble key → positioned <g>
  edges: Map<string, EdgeParts> // scene edge key → parts
  pills: Map<string, SVGGElement>
}

export const createRegistry = (): SceneRegistry => ({
  nodes: new Map(),
  edges: new Map(),
  pills: new Map(),
})

export interface PlacedEdge extends EdgeGeometry {
  pill: Point
  pillW: number
  label: string
  fullLabel: string
}

const translate = (p: Point) => `translate(${p.x} ${p.y})`

/** Write one edge's geometry into its elements (used during drags, tidy glides and restores). */
export function writeEdge(
  parts: EdgeParts,
  geo: Pick<EdgeGeometry, 'd' | 'head' | 'tail'> | null,
  pill: Point,
) {
  const d = geo?.d ?? ''
  parts.line?.setAttribute('d', d)
  parts.hit?.setAttribute('d', d)
  parts.head?.setAttribute('d', geo?.head ?? '')
  parts.tail?.setAttribute('d', geo?.tail ?? '')
  parts.pill?.setAttribute('transform', translate(pill))
  parts.g.style.visibility = geo ? '' : 'hidden'
}

export function writeNode(el: SVGGElement | undefined, p: Point) {
  el?.setAttribute('transform', translate(p))
}
