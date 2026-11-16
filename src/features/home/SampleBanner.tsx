import { FolderOpen } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Banner } from '@/components/ui/banner'
import { Button } from '@/components/ui/button'
import { openShellDialog } from '@/features/home/shell'
import { CONNECTION } from '@/lib/copy'
import { DURATION, EASE } from '@/lib/motion'
import { useAppStore } from '@/lib/store'
import { actions } from '@/lib/store/hooks'

/**
 * First run (plan 60 §5 / §6.1 item 1, §6.6): on the bundled sample workspace, invite the student to open their own
 * folder. Dismissal is a local preference (`sampleBannerDismissed`), so it never comes back on this computer.
 */
export function SampleBanner() {
  const show = useAppStore(
    (s) =>
      s.booted && s.source.kind === 'sample' && s.source.id === 'sample' && !s.prefs.sampleBannerDismissed,
  )
  const reduced = useReducedMotion()
  // Dismissing collapses the banner (and the space under it) instead of making the page jump up in one frame; under
  // reduced motion it only fades. The spacing below lives inside the animated box so it collapses with it.
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          key="sample-banner"
          className="overflow-hidden pb-10"
          exit={
            reduced
              ? { opacity: 0, transition: { duration: DURATION.base } }
              : { opacity: 0, height: 0, paddingBottom: 0 }
          }
          transition={{ duration: DURATION.moderate, ease: EASE.out }}
        >
          <Banner
            tone="info"
            icon={FolderOpen}
            data-testid="sample-banner"
            onDismiss={() => actions().setPrefs({ sampleBannerDismissed: true })}
            dismissLabel="Dismiss sample workspace message"
            actions={
              <>
                <Button size="sm" onClick={() => openShellDialog({ kind: 'openFolder' })}>
                  {CONNECTION.openFolder}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => openShellDialog({ kind: 'help' })}>
                  Open the 5-step guide
                </Button>
              </>
            }
          >
            <p>
              <strong className="font-bold">You’re exploring a sample workspace.</strong> Open a folder to map
              your own course files. They stay on this computer.
            </p>
          </Banner>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
