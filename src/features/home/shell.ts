// src/features/home/shell.ts — opens the shell's dialogs (Add files, New map, Open a folder, Help) from Home and Folders
// through the app shell's dialog host (src/app/shellStore.ts, plan 60 §5: `useShellStore.getState().openDialog(d)`).
import { useShellStore, type ShellDialog } from '@/app/shellStore'

/** The shell dialogs Home and Folders open (Settings › Data owns `reset`). */
export type ShellDialogRequest = Exclude<ShellDialog, { kind: 'reset' }>

export function openShellDialog(dialog: ShellDialogRequest): void {
  useShellStore.getState().openDialog(dialog)
}
