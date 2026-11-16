// src/features/map/MapHeader.tsx — the title block (top left) and the map toolbar (top right). D7: the toolbar's four
// buttons, "Cluster concepts" (a toggle), "Connect", "Add concept" and "Share", are always visible and reachable, even
// while a mode banner shows (the banner drops below the toolbar when the canvas is too narrow for both). Only the title
// block steps back behind the banner.
import { Boxes, GitBranch, Plus, Share2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { WithTooltip } from '@/components/ui/tooltip'
import type { Id } from '@/lib/model/types'
import { useAppStore } from '@/lib/store'
import { useMapStats } from '@/lib/store/hooks'
import { selectView } from '@/lib/store/view'
import { MAP_TEXT } from '@/features/map/strings'
import { cn } from '@/lib/utils'

export interface MapHeaderProps {
  mapId: Id
  /** A mode banner covers the top of the canvas: the title block fades out of its way. */
  titleHidden: boolean
  clustered: boolean
  connecting: boolean
  onCluster(): void
  onConnect(): void
  onAddConcept(): void
  onShare(): void
}

export function MapHeader(p: MapHeaderProps) {
  const name = useAppStore((s) => selectView(s).mapById.get(p.mapId)?.name ?? '')
  const stats = useMapStats(p.mapId)
  const icon = 'size-[34px] rounded-md text-mist-800 hover:text-ink'
  return (
    <>
      <div
        className={cn(
          'pointer-events-none absolute top-6 left-8 z-(--z-map-overlay) max-w-[min(420px,calc(100%-360px))] transition-opacity duration-180',
          // Back only once the banner has faded out, so the two titles never show through each other.
          p.titleHidden ? 'opacity-0 duration-100' : 'delay-150',
        )}
        aria-hidden={p.titleHidden || undefined}
      >
        <p className="text-xs font-bold text-mist-700">{MAP_TEXT.eyebrow}</p>
        <h1 className="mt-0.5 truncate font-display text-3xl text-ink">{name}</h1>
        <p className="mt-1 text-sm text-ink-muted tabular-nums">
          {MAP_TEXT.caption(stats.concepts, stats.files)}
        </p>
      </div>
      <div className="absolute top-5 right-5 z-(--z-map-overlay) flex items-center gap-2">
        <div
          role="toolbar"
          aria-label="Map tools"
          className="flex h-9 items-center gap-0.5 rounded-lg border border-line bg-surface/95 px-0.5 shadow-xs"
        >
          <WithTooltip label={MAP_TEXT.cluster}>
            <Button
              variant="ghost"
              size="icon"
              className={icon}
              aria-label={MAP_TEXT.cluster}
              aria-pressed={p.clustered}
              onClick={p.onCluster}
            >
              <Boxes aria-hidden="true" />
            </Button>
          </WithTooltip>
          <WithTooltip label={MAP_TEXT.connectTip} keys="c">
            <Button
              variant="ghost"
              size="icon"
              className={icon}
              aria-label={MAP_TEXT.connect}
              aria-pressed={p.connecting || undefined}
              onClick={p.onConnect}
            >
              <GitBranch aria-hidden="true" />
            </Button>
          </WithTooltip>
          <WithTooltip label={MAP_TEXT.shareTip}>
            <Button
              variant="ghost"
              size="icon"
              className={icon}
              aria-label={MAP_TEXT.share}
              onClick={p.onShare}
            >
              <Share2 aria-hidden="true" />
            </Button>
          </WithTooltip>
        </div>
        <WithTooltip label={MAP_TEXT.addConcept} keys="n">
          <Button variant="secondary" onClick={p.onAddConcept}>
            <Plus aria-hidden="true" />
            {MAP_TEXT.addConcept}
          </Button>
        </WithTooltip>
      </div>
    </>
  )
}
