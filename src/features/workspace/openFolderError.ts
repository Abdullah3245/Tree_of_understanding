// src/features/workspace/openFolderError.ts — one sentence for a failed workspace.openFolder(), shared by the open-folder
// dialog and the shell's ConnectionBanner ("Choose folder again"), so a folder that cannot be read never fails silently.
import { toFsError } from '@/lib/fs/provider'
import { OPEN_FOLDER } from '@/features/workspace/copy'

export function openFolderErrorMessage(e: unknown): string {
  const code = toFsError(e).code
  return OPEN_FOLDER.failed(OPEN_FOLDER.reasons[code] ?? OPEN_FOLDER.reasons.other!)
}
