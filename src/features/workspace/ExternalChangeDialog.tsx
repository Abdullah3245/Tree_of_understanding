// src/features/workspace/ExternalChangeDialog.tsx — the .tou was edited outside the app while this tab held unsaved changes
// (plan 20 §5.4 case c, plan 60 §6.6). Nothing is written until the student chooses, so the dialog cannot be dismissed
// by Esc or an outside click. Either choice keeps a backup of the other version next to the index file.
import { useState, type ReactNode } from 'react'
import { CircleAlert, HardDrive, MonitorSmartphone } from 'lucide-react'
import { Banner } from '@/components/ui/banner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatDate, formatRelative } from '@/lib/format'
import { workspace } from '@/lib/persist'
import { useAppStore } from '@/lib/store'
import { EXTERNAL } from '@/features/workspace/copy'

type Choice = 'disk' | 'mine'

export function ExternalChangeDialog() {
  const change = useAppStore((s) => s.externalChange)
  const [busy, setBusy] = useState<Choice | null>(null)
  const [failed, setFailed] = useState(false)
  const diskTime = change ? Date.parse(change.diskUpdatedAt) : NaN

  async function resolve(choice: Choice) {
    setBusy(choice)
    setFailed(false)
    try {
      await workspace.resolveExternalChange(choice)
    } catch {
      setFailed(true)
    } finally {
      setBusy(null)
    }
  }

  const block = (e: Event) => e.preventDefault()
  return (
    <Dialog open={!!change}>
      <DialogContent
        size="md"
        showCloseButton={false}
        onEscapeKeyDown={block}
        onPointerDownOutside={block}
        onInteractOutside={block}
        aria-describedby="external-change-description"
      >
        <DialogHeader className="pr-0">
          <DialogTitle className="break-words">{EXTERNAL.title}</DialogTitle>
          <DialogDescription id="external-change-description">{EXTERNAL.body}</DialogDescription>
        </DialogHeader>

        <dl className="grid grid-cols-2 gap-3">
          <Version
            icon={<HardDrive className="size-4" strokeWidth={1.75} aria-hidden="true" />}
            label={EXTERNAL.diskLabel}
            detail={
              Number.isFinite(diskTime) ? (
                <time dateTime={change!.diskUpdatedAt} title={formatDate(diskTime)}>
                  {EXTERNAL.diskWhen(formatRelative(diskTime))}
                </time>
              ) : null
            }
          />
          <Version
            icon={<MonitorSmartphone className="size-4" strokeWidth={1.75} aria-hidden="true" />}
            label={EXTERNAL.mineLabel}
            detail={EXTERNAL.mineWhen}
          />
        </dl>

        {failed && (
          <Banner tone="danger" icon={CircleAlert}>
            {EXTERNAL.failed}
          </Banner>
        )}

        <DialogFooter>
          <Button
            variant="secondary"
            onClick={() => void resolve('disk')}
            loading={busy === 'disk'}
            disabled={busy === 'mine'}
          >
            {EXTERNAL.loadDisk}
          </Button>
          <Button onClick={() => void resolve('mine')} loading={busy === 'mine'} disabled={busy === 'disk'}>
            {EXTERNAL.keepMine}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Version({ icon, label, detail }: { icon: ReactNode; label: string; detail: ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-canvas px-3 py-2.5">
      <dt className="flex items-center gap-2 text-sm font-bold text-ink">
        <span className="text-mist-600">{icon}</span>
        {label}
      </dt>
      {detail && <dd className="mt-0.5 pl-6 text-xs text-ink-muted">{detail}</dd>}
    </div>
  )
}
