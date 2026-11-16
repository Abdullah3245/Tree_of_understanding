import { EyeOff, Link2, Waypoints, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { Button } from '@/components/ui/button'
import type { Concept } from '@/lib/model/types'
import { enter, exit } from '@/lib/motion'

export interface BulkLinkBarProps {
  count: number
  concept: Concept | null
  onChooseConcept(anchor: HTMLElement): void
  onLink(anchor: HTMLElement): void
  /** Marks the selected files private (plan 50 §8), one undo step. Omitted → no button. */
  onMarkPrivate?(): void
  onClear(): void
}

/**
 * The bottom action bar of the Unlinked inbox (plan 60 §6.4): "{k} selected" · choose a concept · "Link {k} files". The
 * link itself goes through the relationship popover, so the label is chosen once for every file (one undo step).
 */
export function BulkLinkBar({
  count,
  concept,
  onChooseConcept,
  onLink,
  onMarkPrivate,
  onClear,
}: BulkLinkBarProps) {
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          role="region"
          aria-label="Selected files"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0, transition: enter() }}
          exit={{ opacity: 0, y: 12, transition: exit() }}
          className="pointer-events-auto absolute inset-x-0 bottom-4 z-(--z-map-overlay) mx-auto flex h-12 w-fit max-w-[calc(100%-32px)] items-center gap-2 rounded-lg bg-inverse pr-1.5 pl-2 text-mint shadow-lg"
        >
          <Button variant="inverse" size="icon-sm" aria-label="Clear selection" onClick={onClear}>
            <X aria-hidden="true" strokeWidth={1.75} />
          </Button>
          <span className="pr-2 text-sm font-bold whitespace-nowrap tabular-nums" aria-live="polite">
            {count} selected
          </span>
          <span aria-hidden="true" className="h-6 w-px bg-mist-700" />
          <Button
            variant="inverse"
            size="sm"
            className="min-w-0"
            onClick={(e) => onChooseConcept(e.currentTarget)}
          >
            <Waypoints aria-hidden="true" strokeWidth={1.75} />
            <span className="max-w-48 truncate">{concept ? concept.name : 'Select concept'}</span>
          </Button>
          {onMarkPrivate && (
            <Button variant="inverse" size="sm" onClick={onMarkPrivate}>
              <EyeOff aria-hidden="true" strokeWidth={1.75} />
              Mark private
            </Button>
          )}
          <Button size="sm" disabled={!concept} onClick={(e) => onLink(e.currentTarget)}>
            <Link2 aria-hidden="true" strokeWidth={1.75} />
            Link {count} {count === 1 ? 'file' : 'files'}
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
