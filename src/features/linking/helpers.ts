// src/features/linking/helpers.ts — pure helpers and timings shared by the linking components.
import type { Id } from '@/lib/model/types'
import type { ClientPoint } from './linkFx'

export const THREAD_DRAW_MS = 280
export const THREAD_FADE_MS = 200
export const RING_MS = 520
/** When the side panel switches to the target concept: once the thread has reached the node and the ring and count
 *  are under way (thread 0–280 ms, ring + count from 200 ms, panel crossfade from 360 ms), so nothing sits still. */
export const PANEL_SWITCH_DELAY_MS = 360

/** True on `/map/{mapId}` in the map view (not Folders): the place where linking should reveal the target concept. */
export function isMapView(pathname: string, search: string, mapId: Id): boolean {
  return pathname === `/map/${mapId}` && new URLSearchParams(search).get('view') !== 'folders'
}

/** The point on the rectangle's border closest to `p` (p itself when it lies inside). */
export function borderPoint(
  p: ClientPoint,
  r: { left: number; top: number; width: number; height: number },
): ClientPoint {
  const x = Math.min(Math.max(p.x, r.left), r.left + r.width)
  const y = Math.min(Math.max(p.y, r.top), r.top + r.height)
  return { x, y }
}

/** A calm S-curve: leaves the source horizontally, arrives at the node horizontally. */
export function threadPath(a: ClientPoint, b: ClientPoint): string {
  const mx = a.x + (b.x - a.x) / 2
  return `M ${a.x} ${a.y} C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x} ${b.y}`
}
