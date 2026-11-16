// src/app/ConnectionBanner.tsx — plan 60 §5: one workspace banner at a time, inside main above the screen, in
// priority order: needs permission › denied › missing › read-only › truncated listing. (The sample-workspace notice
// is Home's own SampleBanner, so it lines up with Home's content column.) Reconnect and "Choose folder again" call the
// workspace inside the click: Chrome only shows its permission prompt and folder picker for a user gesture.
import { AnimatePresence, motion } from 'motion/react'
import { Eye, Info, KeyRound, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Banner, type BannerTone } from '@/components/ui/banner'
import { Button } from '@/components/ui/button'
import { CONNECTION } from '@/lib/copy'
import { enter, exit } from '@/lib/motion'
import { openFolderErrorMessage } from '@/features/workspace'
import { workspace } from '@/lib/persist'
import { useAppStore } from '@/lib/store'

interface BannerSpec {
  id: string
  tone: BannerTone
  icon: LucideIcon
  body: ReactNode
  actions?: ReactNode
}

const quiet = (work: Promise<unknown>) => void work.catch(() => undefined)

/** "Choose folder again": a folder that cannot be read must say so (W6 need), not fail silently. */
const chooseAgain = () =>
  void workspace
    .openFolder()
    .catch((e: unknown) =>
      useAppStore.getState().pushToast({ kind: 'error', message: openFolderErrorMessage(e) }),
    )

function useConnectionBanner(): BannerSpec | null {
  const connection = useAppStore((s) => s.connection)
  const source = useAppStore((s) => s.source)
  const readOnly = useAppStore((s) => s.readOnly)
  const truncated = useAppStore((s) => s.scan.truncated)
  const folder = source.kind === 'folder'
  const name = source.name

  if (folder && connection === 'needs-permission')
    return {
      id: 'needs-permission',
      tone: 'warning',
      icon: KeyRound,
      body: CONNECTION.needsPermission(name),
      actions: (
        <Button size="sm" onClick={() => quiet(workspace.reconnect())}>
          {CONNECTION.reconnect}
        </Button>
      ),
    }
  if (folder && connection === 'denied')
    return {
      id: 'denied',
      tone: 'danger',
      icon: TriangleAlert,
      body: CONNECTION.denied(name),
      actions: (
        <>
          <Button size="sm" variant="secondary" onClick={() => quiet(workspace.reconnect())}>
            {CONNECTION.tryAgain}
          </Button>
          <Button size="sm" variant="secondary" onClick={chooseAgain}>
            {CONNECTION.chooseAgain}
          </Button>
        </>
      ),
    }
  if (folder && connection === 'missing')
    return {
      id: 'missing',
      tone: 'danger',
      icon: TriangleAlert,
      body: CONNECTION.missing(name),
      actions: (
        <Button size="sm" variant="secondary" onClick={chooseAgain}>
          {CONNECTION.chooseAgain}
        </Button>
      ),
    }
  if (readOnly) return { id: 'read-only', tone: 'info', icon: Eye, body: CONNECTION.readOnly }
  if (truncated) return { id: 'truncated', tone: 'info', icon: Info, body: CONNECTION.truncated }
  return null
}

export function ConnectionBanner() {
  const spec = useConnectionBanner()
  return (
    <AnimatePresence initial={false}>
      {spec && (
        <motion.div
          key={spec.id}
          data-slot="connection-banner"
          data-banner={spec.id}
          className="shrink-0 px-6 pt-4"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0, transition: enter() }}
          exit={{ opacity: 0, transition: exit() }}
        >
          <Banner tone={spec.tone} icon={spec.icon} actions={spec.actions}>
            {spec.body}
          </Banner>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
