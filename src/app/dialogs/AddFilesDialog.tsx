// src/app/dialogs/AddFilesDialog.tsx — plan 60 §6.10: bring outside files into the workspace. Each file is copied once
// into Inbox/ (workspace.importFiles) the moment it is chosen or dropped, with a row per file showing its progress;
// bound to a concept, every added file is also linked to it in one undo step.
import * as React from 'react'
import { ShieldCheck, UploadCloud } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FileIcon } from '@/components/ui/file-icon'
import type { ShellDialogProps } from '@/app/dialogs/HelpDialog'
import { useReturnFocus } from '@/app/useReturnFocus'
import { CONNECTION, TOAST } from '@/lib/copy'
import { formatBytes } from '@/lib/format'
import { kindFromExt, splitPath } from '@/lib/model/paths'
import type { FilePath, Id } from '@/lib/model/types'
import { workspace } from '@/lib/persist'
import { useAppStore } from '@/lib/store'
import { actions } from '@/lib/store/hooks'
import { cn } from '@/lib/utils'

export const ACCEPT = '.pdf,.doc,.docx,.ppt,.pptx,.md,.markdown,.txt,.png,.jpg,.jpeg,.gif,.webp'
const FORMATS = ['PDF', 'Word', 'Slides', 'Markdown', 'Text', 'Images'] as const

type RowState = 'copying' | 'added' | 'failed'
interface Row {
  key: string
  name: string
  size: number
  state: RowState
  path?: FilePath
}
const STATE_LABEL: Record<RowState, string> = { copying: 'Copying…', added: 'Added', failed: "Couldn't add" }

export interface AddFilesDialogProps extends ShellDialogProps {
  conceptId?: Id
}

let rowSeq = 0

export function AddFilesDialog({ open, onOpenChange, conceptId }: AddFilesDialogProps) {
  const returnFocus = useReturnFocus(open)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" onCloseAutoFocus={returnFocus}>
        {/* Content unmounts when closed, so every opening starts with an empty list. */}
        <AddFilesBody conceptId={conceptId} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function AddFilesBody({ conceptId, onDone }: { conceptId?: Id; onDone(): void }) {
  const conceptName = useAppStore((s) =>
    conceptId ? s.index.concepts.find((c) => c.id === conceptId)?.name : undefined,
  )
  const readOnly = useAppStore((s) => s.readOnly)
  const [rows, setRows] = React.useState<Row[]>([])
  const [over, setOver] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const inputRef = React.useRef<HTMLInputElement>(null)
  const id = React.useId()

  const add = async (files: File[]) => {
    if (!files.length || readOnly) return
    const fresh: Row[] = files.map((f) => ({
      key: `r${++rowSeq}`,
      name: f.name,
      size: f.size,
      state: 'copying',
    }))
    setRows((r) => [...r, ...fresh])
    setBusy(true)
    const added: FilePath[] = []
    for (let i = 0; i < files.length; i++) {
      const row = fresh[i]!
      let next: Partial<Row>
      try {
        const [path] = await workspace.importFiles([files[i]!], { toast: false })
        if (path) added.push(path)
        next = { state: path ? 'added' : 'failed', path }
      } catch {
        next = { state: 'failed' }
      }
      setRows((r) => r.map((x) => (x.key === row.key ? { ...x, ...next } : x)))
    }
    setBusy(false)
    if (!added.length) return
    if (conceptId && useAppStore.getState().index.concepts.some((c) => c.id === conceptId)) {
      actions().linkFiles(added, conceptId)
      actions().markLinked(added, conceptId)
    } else {
      actions().pushToast({ kind: 'success', message: TOAST.filesAdded(added.length) })
    }
  }

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setOver(false)
    void add(Array.from(e.dataTransfer.files ?? []))
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Bring your ideas together.</DialogTitle>
        <DialogDescription>
          Attach a PDF, document, slides, or your own notes
          {conceptName ? (
            <>
              {' '}
              to <strong className="font-bold text-ink">{conceptName}</strong>
            </>
          ) : null}
          .
        </DialogDescription>
      </DialogHeader>

      <input
        ref={inputRef}
        id={`${id}-input`}
        type="file"
        multiple
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          void add(files)
        }}
      />
      <button
        type="button"
        disabled={readOnly}
        onClick={() => inputRef.current?.click()}
        onDragEnter={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragOver={(e) => {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
        }}
        onDrop={onDrop}
        data-drop-target={over || undefined}
        aria-describedby={`${id}-formats`}
        className={cn(
          'flex h-40 w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed px-6 text-center transition-colors disabled:cursor-not-allowed disabled:opacity-45',
          over
            ? 'border-blue-500 bg-blue-50'
            : 'border-mist-300 bg-surface hover:border-mist-400 hover:bg-mist-50',
        )}
      >
        <UploadCloud
          className={cn('size-7', over ? 'text-blue-600' : 'text-mist-600')}
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span className="text-base font-bold text-ink">Drop files here</span>
        <span className="text-sm text-ink-muted">or click to browse your device</span>
        <span id={`${id}-formats`} className="mt-1.5 flex flex-wrap justify-center gap-1.5">
          <span className="sr-only">Accepted formats:</span>
          {FORMATS.map((f) => (
            <span
              key={f}
              className="rounded-sm border border-mist-300 bg-surface px-1.5 text-xs font-bold text-mist-800"
            >
              {f}
            </span>
          ))}
        </span>
      </button>

      {readOnly && (
        <p role="note" className="text-sm text-ink-muted">
          {CONNECTION.readOnly} Add files from the tab that has the workspace open.
        </p>
      )}

      {rows.length > 0 && (
        <ul aria-label="Files being added" className="flex max-h-52 scroll-thin flex-col overflow-y-auto">
          {rows.map((row) => (
            <li key={row.key} className="flex h-12 items-center gap-3 border-b border-line last:border-b-0">
              <FileIcon kind={kindFromExt(splitPath(row.name).ext)} size={28} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-ink">{row.name}</span>
                <span className="block text-xs text-ink-muted">{formatBytes(row.size)}</span>
              </span>
              <span
                aria-live="polite"
                className={cn(
                  'shrink-0 text-xs font-bold',
                  row.state === 'added' && 'text-success',
                  row.state === 'failed' && 'text-danger',
                  row.state === 'copying' && 'text-ink-muted',
                )}
              >
                {STATE_LABEL[row.state]}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-start gap-3 rounded-lg bg-muted p-4">
        <ShieldCheck
          className="mt-0.5 size-[18px] shrink-0 text-blue-600"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <p className="text-sm text-ink-muted">
          Files stay on this computer. Nothing is uploaded to a server.
        </p>
      </div>

      <DialogFooter>
        <Button onClick={onDone} loading={busy}>
          Done
        </Button>
      </DialogFooter>
    </>
  )
}
