// src/features/map/controls/MapControls.tsx — the bottom-left control bar: zoom (− / 100 % / + / fit), the focus
// toggle with its depth radiogroup (D7), and the map view menu. The zoom label and the disabled state at the limits
// are written by the viewport controller through refs, so zooming never re-renders this bar.
import type { RefObject } from 'react'
import { Focus, Maximize, Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import { WithTooltip } from '@/components/ui/tooltip'
import type { Id } from '@/lib/model/types'
import { useAppStore } from '@/lib/store'
import { MapViewMenu } from '@/features/map/controls/MapViewMenu'
import { markFocusStart } from '@/features/map/hooks/useMapSelection'
import { useMapUi } from '@/features/map/mapUiStore'
import { MAP_TEXT } from '@/features/map/strings'
import { cn } from '@/lib/utils'

type DepthValue = (typeof MAP_TEXT.depthOptions)[number]['value']
const toDepth = (v: DepthValue): 1 | 2 | 'all' => (v === 'all' ? 'all' : v === '2' ? 2 : 1)

const GROUP = 'flex h-9 items-center rounded-lg border border-line bg-surface/95 shadow-xs'

export interface MapControlsProps {
  mapId: Id
  selectedId: Id | null
  zoomLabelRef: RefObject<HTMLSpanElement>
  zoomOutRef: RefObject<HTMLButtonElement>
  zoomInRef: RefObject<HTMLButtonElement>
  onZoomOut(): void
  onZoomIn(): void
  onReset(): void
  onFit(): void
  onTidy(): void
}

export function MapControls({ zoomLabelRef, zoomOutRef, zoomInRef, ...p }: MapControlsProps) {
  const depth = useAppStore((s) => s.prefs.focusDepth)
  const focusEnabled = useMapUi((s) => s.focusEnabled)
  const iconBtn = 'size-[34px] rounded-md text-mist-800 hover:text-ink'

  return (
    <div className="pointer-events-none absolute bottom-4 left-4 z-(--z-map-overlay) flex flex-wrap items-center gap-2">
      <div role="toolbar" aria-label={MAP_TEXT.zoomGroup} className={cn(GROUP, 'pointer-events-auto px-0.5')}>
        <WithTooltip label={MAP_TEXT.zoomOut} keys="-" side="top">
          <Button
            ref={zoomOutRef}
            variant="ghost"
            size="icon"
            className={iconBtn}
            aria-label={MAP_TEXT.zoomOut}
            onClick={p.onZoomOut}
          >
            <Minus aria-hidden="true" />
          </Button>
        </WithTooltip>
        <WithTooltip label="Reset zoom to 100%" keys="1" side="top">
          <Button
            variant="ghost"
            className="h-[34px] min-w-14 px-1.5 text-xs font-bold text-mist-800 tabular-nums hover:text-ink"
            aria-label={MAP_TEXT.resetZoom}
            onClick={p.onReset}
          >
            <span ref={zoomLabelRef}>100%</span>
          </Button>
        </WithTooltip>
        <WithTooltip label={MAP_TEXT.zoomIn} keys="+" side="top">
          <Button
            ref={zoomInRef}
            variant="ghost"
            size="icon"
            className={iconBtn}
            aria-label={MAP_TEXT.zoomIn}
            onClick={p.onZoomIn}
          >
            <Plus aria-hidden="true" />
          </Button>
        </WithTooltip>
        <span className="mx-0.5 h-5 w-px bg-mist-200" aria-hidden="true" />
        <WithTooltip label={MAP_TEXT.fit} keys="0" side="top">
          <Button variant="ghost" size="icon" className={iconBtn} aria-label={MAP_TEXT.fit} onClick={p.onFit}>
            <Maximize aria-hidden="true" />
          </Button>
        </WithTooltip>
      </div>

      <div className={cn(GROUP, 'pointer-events-auto gap-1 pr-0.5 pl-0.5')}>
        <Button
          variant="ghost"
          className="h-[34px] gap-1.5 px-2.5 text-mist-800 hover:text-ink aria-pressed:text-blue-800"
          aria-pressed={focusEnabled}
          aria-label={MAP_TEXT.focusToggle}
          onClick={() => {
            markFocusStart()
            const next = !focusEnabled
            useMapUi.getState().setFocusEnabled(next)
            useMapUi.getState().announce(next ? MAP_TEXT.focusOn : MAP_TEXT.focusOff)
          }}
        >
          <Focus aria-hidden="true" />
          <span>{MAP_TEXT.focusLabel}</span>
        </Button>
        <Segmented<DepthValue>
          size="sm"
          aria-label={MAP_TEXT.focusDepth}
          title={p.selectedId ? undefined : 'Select a concept to focus'}
          value={depth === 'all' ? 'all' : depth === 2 ? '2' : '1'}
          options={MAP_TEXT.depthOptions}
          className="bg-transparent"
          onValueChange={(v) => {
            markFocusStart()
            useAppStore.getState().setPrefs({ focusDepth: toDepth(v) })
            const label = MAP_TEXT.depthOptions.find((o) => o.value === v)?.label ?? ''
            useMapUi.getState().announce(MAP_TEXT.depth(label))
          }}
        />
      </div>

      <div className={cn(GROUP, 'pointer-events-auto px-0.5')}>
        <MapViewMenu mapId={p.mapId} selectedId={p.selectedId} onTidy={p.onTidy} />
      </div>
    </div>
  )
}
