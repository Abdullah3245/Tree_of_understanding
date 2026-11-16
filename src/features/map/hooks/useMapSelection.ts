// src/features/map/hooks/useMapSelection.ts — the selected concept lives in the URL (`?concept=`), so Back, reload and
// shared links all agree. Selecting starts the R6 timer that the focus effect stops (D16 `focus:update`).
import { useCallback } from 'react'
import { useSearchParams } from 'react-router'
import type { Id } from '@/lib/model/types'
import { useAppStore } from '@/lib/store'

let focusStart: number | null = null
/** Marks the start of a focus update (selection or depth change); MapCanvas records the time to the next frame. */
export function markFocusStart(): void {
  focusStart = performance.now()
  try {
    performance.mark('tou:focus-start')
  } catch {
    /* User Timing unavailable: the metric still records */
  }
}
/** Returns and clears the pending start time. */
export function takeFocusStart(): number | null {
  const t = focusStart
  focusStart = null
  return t
}

export function useMapSelection(): { conceptId: Id | null; select(id: Id | null): void } {
  const [params, setParams] = useSearchParams()
  const conceptId = params.get('concept')
  const select = useCallback(
    (id: Id | null) => {
      markFocusStart()
      setParams(
        (p) => {
          const next = new URLSearchParams(p)
          if (id) next.set('concept', id)
          else next.delete('concept')
          next.delete('file')
          return next
        },
        { replace: true },
      )
      if (!id) return
      const s = useAppStore.getState()
      const unitId = s.index.concepts.find((c) => c.id === id)?.unitId
      if (unitId && s.index.units.find((u) => u.id === unitId)?.collapsed) s.setUnitCollapsed(unitId, false)
    },
    [setParams],
  )
  return { conceptId, select }
}
