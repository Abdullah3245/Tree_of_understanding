// src/features/map/hooks/useLinkPulse.ts — the map's half of the "link made" moment (plan 60 §3, D8): when a link
// lands on a concept of this map, a 3 px blue-300 ring grows from the node's border to 14 px outside it and fades
// (520 ms). W2's LinkThread draws the thread to it first, using getNodeClientRect(). The ring lives inside the node,
// so it follows the camera if the student pans meanwhile. Skipped under prefers-reduced-motion.
import { useEffect, useLayoutEffect, useRef } from 'react'
import { prefersReducedMotion } from '@/lib/motion'
import { useAppStore } from '@/lib/store'
import type { SceneRegistry } from '@/features/map/registry'

export const LINK_PULSE_DELAY_MS = 200 // as the thread (280 ms) is arriving
export const LINK_PULSE_MS = 520
/** How far the ring travels outside the node border, in map units (plan 60 §3: "grows 0→14 px"). */
export const LINK_PULSE_GROW = 14

export function useLinkPulse(registry: SceneRegistry, conceptIds: ReadonlySet<string>): void {
  const lastLinked = useAppStore((s) => s.lastLinked)
  const seen = useRef(lastLinked?.at ?? 0)
  const ids = useRef(conceptIds)
  useLayoutEffect(() => {
    ids.current = conceptIds
  }, [conceptIds])
  useEffect(() => {
    if (!lastLinked || lastLinked.at === seen.current) return
    seen.current = lastLinked.at
    if (!ids.current.has(lastLinked.conceptId) || prefersReducedMotion()) return
    const timer = setTimeout(() => {
      const ring = registry.nodes.get(lastLinked.conceptId)?.querySelector<SVGRectElement>('.map-pulse')
      if (!ring || typeof ring.animate !== 'function') return
      // Scale each axis so the ring ends the same 14 px outside on all four sides (the stroke does not scale:
      // vector-effect in map.css). Transform and opacity only.
      const w = ring.width.baseVal.value || 1
      const h = ring.height.baseVal.value || 1
      const sx = (w + LINK_PULSE_GROW * 2) / w
      const sy = (h + LINK_PULSE_GROW * 2) / h
      ring.animate(
        [
          { opacity: 0, transform: 'scale(1)' },
          { opacity: 1, transform: 'scale(1)', offset: 0.08 },
          { opacity: 0, transform: `scale(${sx}, ${sy})` },
        ],
        { duration: LINK_PULSE_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      )
    }, LINK_PULSE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [lastLinked, registry])
}
