// src/features/map/ModeBanner.tsx — the link-mode / connect-mode banner at the top of the canvas (plan 60 §6.2).
// D26: its heading (tabIndex −1) receives focus when the mode starts and sits BEFORE the svg in the DOM, so one Tab
// reaches the first target. The Cancel button is the same banner visually but is rendered after the svg
// (ModeBannerActions), so it never stands between the heading and the targets.
import { forwardRef } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { GitBranch, Link2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { MAP_TEXT } from '@/features/map/strings'

// D7 keeps the map toolbar (top right, ~270 px wide) visible in every mode: on a canvas narrower than 1160 px the
// centred 560 px banner would cover it, so there the banner sits just below the toolbar instead of beside it.
const FRAME =
  'absolute top-16 left-1/2 z-(--z-popover) h-16 w-[min(560px,calc(100%-48px))] -translate-x-1/2 rounded-xl @min-[1160px]:top-4'

export interface BannerContent {
  kind: 'link' | 'connect'
  title: string
  body: React.ReactNode
}

export const ModeBanner = forwardRef<HTMLHeadingElement, { content: BannerContent | null }>(
  function ModeBanner({ content }, ref) {
    return (
      <AnimatePresence>
        {content && (
          <motion.div
            key="banner"
            role="status"
            className={cn(
              FRAME,
              'flex items-center gap-3 bg-inverse pr-36 pl-3 text-inverse-foreground shadow-lg',
            )}
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8, transition: { duration: DURATION.fast, ease: EASE.in } }}
            transition={{ duration: DURATION.base, ease: EASE.out }}
            data-mode-banner={content.kind}
          >
            <span
              className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-mist-800"
              aria-hidden="true"
            >
              {content.kind === 'link' ? (
                <Link2 className="size-5 text-blue-200" strokeWidth={1.75} />
              ) : (
                <GitBranch className="size-5 text-blue-200" strokeWidth={1.75} />
              )}
            </span>
            <div className="min-w-0">
              <h2
                ref={ref}
                tabIndex={-1}
                className="truncate font-display text-xl leading-6 text-mint outline-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300 focus-visible:outline-solid"
              >
                {content.title}
              </h2>
              <p className="truncate text-xs text-mist-300">{content.body}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    )
  },
)

/** The banner's Cancel, positioned over the banner's right end but after the svg in the DOM (D26). */
export function ModeBannerActions({ open, onCancel }: { open: boolean; onCancel(): void }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="banner-actions"
          className={cn(FRAME, 'pointer-events-none flex items-center justify-end pr-3')}
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8, transition: { duration: DURATION.fast, ease: EASE.in } }}
          transition={{ duration: DURATION.base, ease: EASE.out }}
        >
          <span className="mr-3 h-8 w-px bg-mist-700" aria-hidden="true" />
          <Button
            variant="inverse"
            size="sm"
            className="pointer-events-auto gap-2 text-mint"
            onClick={onCancel}
          >
            {MAP_TEXT.cancel}
            <Kbd keys="esc" inverse aria-hidden="true" />
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
