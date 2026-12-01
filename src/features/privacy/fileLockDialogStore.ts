// src/features/privacy/fileLockDialogStore.ts — which file-lock dialog is open. One host (FileLockDialogHost, mounted by the
// shell's DialogHost) serves the file panel, the Library row menu and anything else that asks.
import { create } from 'zustand'
import type { FilePath } from '@/lib/model/types'

export type FileLockDialogMode = 'lock' | 'unlock' | 'remove' | 'forgot'
export interface FileLockDialogRequest {
  path: FilePath
  mode: FileLockDialogMode
  /** Bumped on every open, so the same file asked twice starts a fresh form. */
  session: number
}
interface FileLockDialogState {
  request: FileLockDialogRequest | null
  open: boolean
}

export const useFileLockDialog = create<FileLockDialogState>(() => ({ request: null, open: false }))

let session = 0
export function openFileLockDialog(path: FilePath, mode: FileLockDialogMode): void {
  useFileLockDialog.setState({ request: { path, mode, session: ++session }, open: true })
}
/** Keeps the request while the dialog fades out (its text must not change under the exit animation). */
export function closeFileLockDialog(): void {
  useFileLockDialog.setState({ open: false })
}
