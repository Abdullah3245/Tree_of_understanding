import { memo } from 'react'
import { ArrowUpRight, Star } from 'lucide-react'
import { Link } from 'react-router'
import { AnimatedNumber } from '@/components/ui/animated-number'
import { Button } from '@/components/ui/button'
import { iconByName } from '@/components/ui/icons'
import { WithTooltip } from '@/components/ui/tooltip'
import { MapThumbnail } from '@/features/home/MapThumbnail'
import type { ConceptMap } from '@/lib/model/types'
import { actions, useMapStats } from '@/lib/store/hooks'
import { cn } from '@/lib/utils'

export interface MapCardProps {
  map: ConceptMap
}

/**
 * One subject: a picture of its real concepts, its name and its counts (plan 60 §6.1). The whole card is one link
 * ("Open {map} map", stretched over the card with ::after); the star sits above that layer as its own button, so
 * there is never a button inside a link. Hover lifts the card 2 px (transform only, none under reduced motion).
 */
export const MapCard = memo(function MapCard({ map }: MapCardProps) {
  const stats = useMapStats(map.id)
  const MapIcon = iconByName(map.icon)
  const starred = !!map.starred
  const starLabel = `${starred ? 'Unfavorite' : 'Favorite'} ${map.name}`

  return (
    <article
      data-map-id={map.id}
      className={cn(
        'group/card relative flex flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-xs',
        'transition-[translate,box-shadow,border-color] duration-180 ease-out',
        'hover:-translate-y-0.5 hover:border-mist-300 hover:shadow-md motion-reduce:hover:translate-y-0',
        'has-focus-visible:border-blue-300',
      )}
    >
      <MapThumbnail mapId={map.id} />
      <div className="flex items-start gap-3 p-5">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 font-display text-2xl text-ink">
            <MapIcon className="size-[18px] shrink-0 text-mist-600" strokeWidth={1.75} aria-hidden="true" />
            <Link
              to={`/map/${map.id}`}
              aria-label={`Open ${map.name} map`}
              className="truncate outline-none after:absolute after:inset-0 after:z-0 after:rounded-lg focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus"
            >
              {map.name}
            </Link>
          </h3>
          <p className="mt-1 text-sm text-ink-muted tabular-nums">
            <AnimatedNumber value={stats.files} /> {stats.files === 1 ? 'file' : 'files'} ·{' '}
            <AnimatedNumber value={stats.concepts} /> {stats.concepts === 1 ? 'concept' : 'concepts'}
          </p>
        </div>
        <ArrowUpRight
          className="mt-1.5 size-[18px] shrink-0 text-mist-600 transition-[translate,color] duration-180 group-hover/card:translate-x-0.5 group-hover/card:-translate-y-0.5 group-hover/card:text-blue-600 motion-reduce:group-hover/card:translate-none"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      </div>
      <WithTooltip label={starLabel} side="left">
        <Button
          variant="secondary"
          size="icon-sm"
          aria-label={starLabel}
          aria-pressed={starred}
          onClick={() => actions().toggleMapStar(map.id)}
          className="absolute top-3 right-3 z-10 bg-surface/90 backdrop-blur-[2px]"
        >
          <Star
            className={cn(starred ? 'fill-blue-600 text-blue-600' : 'text-mist-700')}
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </Button>
      </WithTooltip>
    </article>
  )
})
