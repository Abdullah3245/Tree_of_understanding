// src/features/map/hooks/useWheel.ts — wheel, two-finger scroll and pinch (D11). A native non-passive listener:
// React registers onWheel as passive, so preventDefault there could not stop the page from zooming or scrolling.
import { useEffect, type RefObject } from 'react'
import { panBy, resolveWheel, zoomAt } from '@/lib/graph/viewport'
import { useAppStore } from '@/lib/store'
import type { ViewportController } from '@/features/map/hooks/useViewport'

export function useWheel(stageRef: RefObject<HTMLDivElement | null>, vp: ViewportController): void {
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const onWheel = (e: WheelEvent) => {
      // A scrolling popover or editor inside the canvas keeps its own wheel.
      if ((e.target as Element | null)?.closest?.('[data-map-scrollable]')) return
      e.preventDefault()
      const action = resolveWheel(e, useAppStore.getState().prefs.wheelMode)
      const v = vp.get()
      if (action.kind === 'zoom') {
        const s = vp.gesture() ? vp.stage() : vp.refreshStage()
        vp.gestureStarted('zoom')
        vp.schedule(zoomAt(v, { x: e.clientX - s.left, y: e.clientY - s.top }, action.factor))
      } else {
        vp.gestureStarted('pan')
        vp.schedule(panBy(v, action.dx, action.dy))
      }
      vp.gestureTouched()
    }
    stage.addEventListener('wheel', onWheel, { passive: false })
    return () => stage.removeEventListener('wheel', onWheel)
  }, [stageRef, vp])
}
