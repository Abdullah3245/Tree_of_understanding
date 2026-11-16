// src/features/linking/linkFx.ts — linking-local UI state that the app store does not need to know about:
// where a link "comes from" on screen (for the LinkThread), which control started it (for focus return, D26),
// and the thread currently playing. Not persisted, never holds file contents.
import { create } from 'zustand'
import type { Id } from '@/lib/model/types'

export interface ClientPoint {
  x: number
  y: number
}
export interface LinkFlight {
  id: number
  from: ClientPoint
  conceptId: Id
}
interface LinkFxState {
  /** The on-screen origin of the link in progress: the file row a drag started on, or the panel's link button. */
  source: (ClientPoint & { at: number }) | null
  /** The control that started link mode / opened the popover; focus returns here on cancel or confirm (D26). */
  trigger: HTMLElement | null
  /** Armed by the popover just before confirmLink; LinkThread plays it when `lastLinked` names the same concept. */
  flight: LinkFlight | null
  setSource(point: ClientPoint | null): void
  setTrigger(el: HTMLElement | null): void
  arm(from: ClientPoint, conceptId: Id): void
  land(): void
}

let flightId = 0
export const useLinkFx = create<LinkFxState>()((set) => ({
  source: null,
  trigger: null,
  flight: null,
  setSource: (point) => set({ source: point ? { ...point, at: Date.now() } : null }),
  setTrigger: (trigger) => set({ trigger }),
  arm: (from, conceptId) => set({ flight: { id: ++flightId, from, conceptId } }),
  land: () => set({ flight: null, source: null }),
}))

/** A source older than this is ignored (the user wandered off and came back to link something else). */
export const SOURCE_TTL_MS = 5 * 60_000

/** The recorded origin, unless it is stale. */
export function freshSource(): ClientPoint | null {
  const source = useLinkFx.getState().source
  return source && Date.now() - source.at < SOURCE_TTL_MS ? { x: source.x, y: source.y } : null
}

/** Where a thread leaves a file row or a button: the vertical middle of the edge that faces the map (the side panel
 *  sits to the right of the canvas, so that is the left edge). */
export function exitPoint(el: Element): ClientPoint {
  const r = el.getBoundingClientRect()
  return { x: r.left, y: r.top + r.height / 2 }
}

/** Records `el` as the origin and the trigger of a link that is about to start. */
export function noteLinkOrigin(el: HTMLElement | null): void {
  const fx = useLinkFx.getState()
  fx.setTrigger(el)
  fx.setSource(el ? exitPoint(el) : null)
}

/** Moves focus back to the control that started linking, if it is still on screen. Returns true when it did. */
export function returnFocusToTrigger(): boolean {
  const el = useLinkFx.getState().trigger
  useLinkFx.getState().setTrigger(null)
  if (el && el.isConnected && !el.hasAttribute('disabled')) {
    el.focus({ preventScroll: true })
    return document.activeElement === el
  }
  return false
}
