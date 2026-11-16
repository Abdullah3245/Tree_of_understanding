// src/app/StatusBar.tsx — plan 60 §5 status bar: save state (live region) · workspace activity and text-reading
// progress · privacy status and Lock.
import type { ReactNode } from 'react'
import { CircleAlert, CircleCheck, Eye, LoaderCircle, Lock, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { WithTooltip } from '@/components/ui/tooltip'
import { LOCK_SHORTCUT, PrivacyStatusButton, lockNow, useLockAvailable } from '@/features/privacy'
import { IndexProgress } from '@/features/workspace'
import { SlotBoundary } from '@/app/ErrorBoundary'
import { SAVE_STATE } from '@/lib/copy'
import { workspace } from '@/lib/persist'
import { useSearchStatus } from '@/lib/search'
import { selectView, useAppStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { workspaceLabel } from '@/app/workspaceLabel'

export function StatusBar() {
  return (
    <footer
      data-slot="statusbar"
      className="flex h-(--statusbar-h) min-w-0 items-center gap-4 border-t border-line bg-muted px-4 text-xs text-ink-muted"
    >
      <SaveState />
      <WorkspaceActivity />
      <PrivacyAndLock />
    </footer>
  )
}

function SaveState() {
  const save = useAppStore((s) => s.save)
  const readOnly = useAppStore((s) => s.readOnly)
  let content: ReactNode
  if (readOnly) {
    content = (
      <>
        <Eye className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <span className="truncate">Read-only in this tab</span>
      </>
    )
  } else if (save.state === 'error') {
    content = (
      <>
        <CircleAlert className="size-3.5 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
        <span className="truncate text-danger">{SAVE_STATE.error}</span>
        <button
          type="button"
          onClick={() => void workspace.flush().catch(() => undefined)}
          className="shrink-0 cursor-pointer rounded-sm font-bold text-blue-600 underline-offset-2 hover:text-blue-700 hover:underline"
        >
          {SAVE_STATE.retry}
        </button>
      </>
    )
  } else if (save.state === 'local-only') {
    content = (
      <>
        <TriangleAlert className="size-3.5 shrink-0 text-warning" strokeWidth={1.75} aria-hidden="true" />
        <span className="truncate">{SAVE_STATE.localOnly}</span>
      </>
    )
  } else if (save.state === 'pending' || save.state === 'saving') {
    content = (
      <>
        <LoaderCircle className="size-3.5 shrink-0 animate-spin" strokeWidth={1.75} aria-hidden="true" />
        <span className="truncate">{SAVE_STATE.saving}</span>
      </>
    )
  } else {
    content = (
      <>
        <CircleCheck className="size-3.5 shrink-0 text-success" strokeWidth={1.75} aria-hidden="true" />
        <span className="truncate">{SAVE_STATE.saved}</span>
      </>
    )
  }
  return (
    <div
      role="status"
      aria-live="polite"
      data-save-state={readOnly ? 'read-only' : save.state}
      className="flex min-w-0 flex-1 items-center gap-1.5"
    >
      {content}
    </div>
  )
}

function WorkspaceActivity() {
  const source = useAppStore((s) => s.source)
  const activity = useAppStore((s) => s.activity)
  const scanning = useAppStore((s) => s.scan.status === 'scanning')
  const scanError = useAppStore((s) => s.scan.status === 'error')
  const listed = useAppStore((s) => s.scan.files.length)
  const durationMs = useAppStore((s) => s.scan.durationMs)
  const visible = useAppStore((s) => selectView(s).files.reduce((n, f) => (f.missing ? n : n + 1), 0))
  const search = useSearchStatus()
  // The exact listing time (R3: < 2 s) is one hover away; the bar itself stays calm.
  const detail =
    durationMs !== null ? `Listed ${listed} files in ${Math.round(durationMs)} ms` : `Listed ${listed} files`

  let busy: string | null = null
  if (activity?.phase === 'listing') busy = `Listing files… ${activity.found}`
  else if (activity?.phase === 'indexing') busy = 'Building your index…'
  else if (scanning) busy = 'Listing files…'

  return (
    <div className="flex min-w-0 shrink items-center gap-4" data-slot="workspace-activity">
      {busy ? (
        <span className="flex items-center gap-1.5 tabular-nums">
          <LoaderCircle className="size-3.5 shrink-0 animate-spin" strokeWidth={1.75} aria-hidden="true" />
          {busy}
        </span>
      ) : (
        <span className={cn('truncate', scanError && 'text-danger')} title={detail}>
          {workspaceLabel(source.name)} · {visible} {visible === 1 ? 'file' : 'files'}
        </span>
      )}
      <SlotBoundary name="index-progress">
        <IndexProgress status={search} variant="inline" />
      </SlotBoundary>
    </div>
  )
}

function PrivacyAndLock() {
  const lockAvailable = useLockAvailable()
  return (
    <div className="flex shrink-0 items-center gap-1">
      <SlotBoundary name="privacy-status">
        <PrivacyStatusButton />
      </SlotBoundary>
      <WithTooltip
        label={lockAvailable ? 'Lock now' : 'Set a passcode to lock'}
        keys={lockAvailable ? LOCK_SHORTCUT : undefined}
        side="top"
      >
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Lock workspace"
          onClick={() => lockNow()}
          className="size-6 text-mist-700 [&_svg]:size-3.5"
        >
          <Lock aria-hidden="true" strokeWidth={1.75} />
        </Button>
      </WithTooltip>
    </div>
  )
}
