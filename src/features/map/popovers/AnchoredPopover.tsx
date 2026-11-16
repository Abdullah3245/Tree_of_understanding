// src/features/map/popovers/AnchoredPopover.tsx — a Radix popover pinned to a client point (an edge pill, a drop
// point) through a virtual anchor, so no DOM element has to be positioned over the transformed map.
//
// Placement: below the point when the popover fits there, above when it fits there, otherwise beside the point (right,
// flipping left). Radix only slides a popover along the edge of its side, so a tall "bottom" popover on a short window
// could never be pulled back on screen; beside the point it slides vertically. The `footer` (Cancel / Save) sits
// outside the scrolling region, so the commit buttons stay visible even when the body has to scroll (200 % zoom).
import { useMemo, useState, type ReactNode } from 'react'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import type { Point } from '@/lib/graph/geometry'
import { cn } from '@/lib/utils'
import { POPOVER_OFFSET as OFFSET, POPOVER_PAD as PAD, sideFor, type AnchoredSide } from './placement'

export function AnchoredPopover({
  anchor,
  onClose,
  label,
  className,
  children,
  footer,
  estimatedHeight = 460,
}: {
  anchor: Point
  onClose(): void
  label: string
  className?: string
  children: ReactNode
  /** Rendered below the scrolling body, always visible. */
  footer?: ReactNode
  /** About how tall the popover is: picks the side it fits on. */
  estimatedHeight?: number
}) {
  const { x, y } = anchor
  const [side] = useState<AnchoredSide>(() =>
    sideFor(y, estimatedHeight, typeof window === 'undefined' ? 800 : window.innerHeight),
  )
  const virtual = useMemo(
    () => ({
      current: {
        getBoundingClientRect: () =>
          ({
            x,
            y,
            left: x,
            top: y,
            right: x,
            bottom: y,
            width: 0,
            height: 0,
            toJSON: () => ({}),
          }) as DOMRect,
      },
    }),
    [x, y],
  )
  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor virtualRef={virtual} />
      <PopoverContent
        side={side}
        sideOffset={OFFSET}
        collisionPadding={PAD}
        aria-label={label}
        className={cn(
          'flex max-h-(--radix-popover-content-available-height) w-[340px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-xl p-0',
          className,
        )}
        onKeyDown={(e) => {
          // Esc closes here; stop it so the map does not also clear the selection.
          if (e.key === 'Escape') e.stopPropagation()
        }}
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5" data-map-scrollable="">
          {children}
        </div>
        {footer && (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-line px-5 py-3">
            {footer}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
