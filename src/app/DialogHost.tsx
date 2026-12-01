// src/app/DialogHost.tsx — renders the shell dialogs from useShellStore().dialog (plan 60 §5, PLAN D13: help, newMap,
// addFiles, openFolder, reset). The shell's own dialogs stay mounted so Radix can play their exit animation and return
// focus to the trigger. OpenFolderDialog is the workspace area's (W6), controlled the same way.
import { FileLockDialogHost } from '@/features/privacy/FileLockDialog'
import { OpenFolderDialog } from '@/features/workspace'
import { AddFilesDialog } from '@/app/dialogs/AddFilesDialog'
import { HelpDialog } from '@/app/dialogs/HelpDialog'
import { NewMapDialog } from '@/app/dialogs/NewMapDialog'
import { ResetDialog } from '@/app/dialogs/ResetDialog'
import { shell, useShellStore, type ShellDialogKind } from '@/app/shellStore'

export function DialogHost() {
  const dialog = useShellStore((s) => s.dialog)
  const kind = dialog?.kind ?? null
  const conceptId = dialog?.kind === 'addFiles' ? dialog.conceptId : undefined

  const bind = (k: ShellDialogKind) => ({
    open: kind === k,
    onOpenChange: (open: boolean) => {
      if (!open && shell().dialog?.kind === k) shell().closeDialog()
    },
  })

  return (
    <>
      <HelpDialog {...bind('help')} />
      <NewMapDialog {...bind('newMap')} />
      <AddFilesDialog {...bind('addFiles')} conceptId={conceptId} />
      <ResetDialog {...bind('reset')} />
      <OpenFolderDialog {...bind('openFolder')} />
      <FileLockDialogHost />
    </>
  )
}
