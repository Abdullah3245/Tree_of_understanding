// src/features/map/MapLiveRegion.tsx — the map's polite announcements (selection, depth, moves, clusters, modes).
import { useMapUi } from '@/features/map/mapUiStore'

export function MapLiveRegion() {
  const { text, seq } = useMapUi((s) => s.announcement)
  return (
    <div className="sr-only" aria-live="polite" aria-atomic="true">
      {/* Re-keyed so the same sentence twice is announced twice. */}
      <span key={seq}>{text}</span>
    </div>
  )
}
