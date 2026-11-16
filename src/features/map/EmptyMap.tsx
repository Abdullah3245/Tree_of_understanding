// src/features/map/EmptyMap.tsx — a map with no concepts yet: one calm invitation in the middle of the canvas.
import { Plus, Waypoints } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { RevealText } from '@/components/ui/reveal-text'
import { EMPTY } from '@/lib/copy'

export function EmptyMap({ onAdd }: { onAdd(): void }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-(--z-map-overlay) flex items-center justify-center p-8">
      <EmptyState
        size="page"
        icon={Waypoints}
        className="pointer-events-auto rounded-2xl"
        title={
          <RevealText
            as="h2"
            align="center"
            text={EMPTY.map.title}
            className="font-display text-2xl text-ink"
          />
        }
        body={EMPTY.map.body}
        action={
          <Button onClick={onAdd}>
            <Plus aria-hidden="true" />
            {EMPTY.map.action}
          </Button>
        }
      />
    </div>
  )
}
