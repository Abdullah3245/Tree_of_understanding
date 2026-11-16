// @/features/workspace (PLAN §2): the open-folder flow, the reading gate, the .tou conflict dialog and index progress.
// Mount WorkspaceGate and ExternalChangeDialog once in the shell; OpenFolderDialog is controlled by the dialog host.
export { WorkspaceGate, GATE_DELAY_MS, GATE_MIN_VISIBLE_MS, type WorkspaceGateProps } from './WorkspaceGate'
export { OpenFolderDialog, type OpenFolderDialogProps } from './OpenFolderDialog'
export { ExternalChangeDialog } from './ExternalChangeDialog'
export { IndexProgress, type IndexProgressProps } from './IndexProgress'
export { isIndexing, type IndexStatusLike } from './indexStatus'
export { openFolderErrorMessage } from './openFolderError'
