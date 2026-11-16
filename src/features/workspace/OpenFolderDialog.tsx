// src/features/workspace/OpenFolderDialog.tsx — "Map your own course folder" (plan 60 §6.6). Explains the three promises,
// shows exactly what the folder gains (one index file), then opens Chrome's folder picker inside the click.
// Cancelled picker → the dialog stays, silently. Once a folder is picked the dialog steps aside: WorkspaceGate takes
// over when reading takes longer than 400 ms, and the controller toasts "Opened {folder} · {n} files.".
import { useEffect, useRef, useState } from 'react'
import {
  CircleAlert,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  Info,
  Link2,
  TriangleAlert,
} from 'lucide-react'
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
import { isFolderAccessSupported } from '@/lib/fs/folderProvider'
import { TOU_FILENAME } from '@/lib/model/types'
import { workspace } from '@/lib/persist'
import { useAppStore } from '@/lib/store'
import { STORE_TOAST } from '@/lib/store/messages'
import { OPEN_FOLDER } from '@/features/workspace/copy'
import { openFolderErrorMessage } from '@/features/workspace/openFolderError'

export interface OpenFolderDialogProps {
  open: boolean
  onOpenChange(open: boolean): void
  /** Called after a folder was opened (the dialog has already asked to close). */
  onOpened?(): void
}

const PROMISES = [
  { Icon: HardDrive, text: OPEN_FOLDER.promises.local },
  { Icon: FileText, text: OPEN_FOLDER.promises.index },
  { Icon: Link2, text: OPEN_FOLDER.promises.link },
] as const

export function OpenFolderDialog({ open, onOpenChange, onOpened }: OpenFolderDialogProps) {
  const supported = isFolderAccessSupported()
  const readOnly = useAppStore((s) => s.readOnly)
  const picking = useAppStore((s) => s.activity?.kind === 'open')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // True while the dialog is open AND mounted: a dialog host that unmounts it on close must not swallow a late error.
  const openRef = useRef(open)
  useEffect(() => {
    openRef.current = open
    return () => {
      openRef.current = false
    }
  }, [open])

  /** Closing always leaves a clean dialog for next time. */
  const change = (next: boolean) => {
    if (!next) setError(null)
    onOpenChange(next)
  }

  // The picker returned a folder: step aside so the reading progress (WorkspaceGate) is what the student sees.
  useEffect(() => {
    if (open && picking) onOpenChange(false)
  }, [open, picking, onOpenChange])

  async function choose() {
    setError(null)
    setBusy(true)
    try {
      const result = await workspace.openFolder() // the picker needs this click's user activation
      if (result === 'opened') {
        if (openRef.current) change(false)
        onOpened?.()
      }
    } catch (e) {
      const message = openFolderErrorMessage(e)
      if (openRef.current) setError(message)
      else useAppStore.getState().pushToast({ kind: 'error', message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent size="md" aria-describedby="open-folder-description">
        <DialogHeader>
          <DialogTitle>{OPEN_FOLDER.title}</DialogTitle>
          <DialogDescription id="open-folder-description">{OPEN_FOLDER.description}</DialogDescription>
        </DialogHeader>

        <ul className="grid gap-3" aria-label="What happens when you open a folder">
          {PROMISES.map(({ Icon, text }) => (
            <li key={text} className="flex items-start gap-3">
              <span className="mt-px flex size-8 shrink-0 items-center justify-center rounded-md bg-mist-100 text-mist-700">
                <Icon className="size-4" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <span className="pt-1.5 text-sm leading-5 text-ink">{text}</span>
            </li>
          ))}
        </ul>

        <FolderPreview />

        {!supported ? (
          <Banner tone="warning" icon={TriangleAlert}>
            {OPEN_FOLDER.unsupported}
          </Banner>
        ) : error ? (
          <Banner tone="danger" icon={CircleAlert}>
            {error}
          </Banner>
        ) : readOnly ? (
          <Banner tone="info" icon={Info}>
            {STORE_TOAST.readOnly}
          </Banner>
        ) : (
          <p className="flex items-center gap-2 text-sm text-ink-muted">
            <FolderOpen className="size-4 shrink-0 text-mist-600" strokeWidth={1.75} aria-hidden="true" />
            {OPEN_FOLDER.hint}
          </p>
        )}

        <DialogFooter>
          <Button variant="secondary" onClick={() => change(false)}>
            {OPEN_FOLDER.cancel}
          </Button>
          <Button onClick={() => void choose()} loading={busy} disabled={!supported || readOnly}>
            {OPEN_FOLDER.choose}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/**
 * The one concrete picture of promise 2: a folder as Finder would list it, with the single file the app adds.
 * Decorative for screen readers (the promise above already says it in words).
 */
function FolderPreview() {
  return (
    <figure className="rounded-lg border border-line bg-canvas px-4 py-3" aria-hidden="true">
      <figcaption className="mb-2 text-xs text-ink-muted">{OPEN_FOLDER.previewLabel}</figcaption>
      <div className="grid gap-1 text-sm text-ink">
        <div className="flex items-center gap-2 font-bold">
          <FolderOpen className="size-4 text-mist-600" strokeWidth={1.75} />
          {OPEN_FOLDER.previewFolder}
        </div>
        {OPEN_FOLDER.previewChildren.map((name) => (
          <div key={name} className="flex items-center gap-2 pl-6 text-ink-muted">
            <Folder className="size-4 text-mist-500" strokeWidth={1.75} />
            {name}
          </div>
        ))}
        <div className="-mx-2 flex items-center gap-2 rounded-md bg-blue-50 py-0.5 pr-2 pl-8 text-blue-800">
          <FileText className="size-4 text-blue-600" strokeWidth={1.75} />
          <span className="min-w-0 truncate">{TOU_FILENAME}</span>
          <span className="ml-auto shrink-0 rounded-full border border-blue-200 bg-surface px-2 text-xs font-bold text-blue-700">
            {OPEN_FOLDER.previewNew}
          </span>
        </div>
      </div>
    </figure>
  )
}
