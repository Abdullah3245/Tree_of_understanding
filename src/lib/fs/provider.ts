// src/lib/fs/provider.ts — the one interface features and the persistence controller talk to.
import type { FilePath, FileStamp, ScanResult, WorkspaceFile, WorkspaceSource } from '@/lib/model/types'
import type { ScanOptions } from '@/lib/fs/scan'

export type FsErrorCode =
  | 'unsupported'
  | 'cancelled'
  | 'permission'
  | 'not-found'
  | 'folder-missing'
  | 'changed'
  | 'locked'
  | 'quota'
  | 'too-large'
  | 'unknown'
export class FsError extends Error {
  readonly code: FsErrorCode
  constructor(code: FsErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'FsError'
    this.code = code
  }
}
const BY_NAME: Record<string, FsErrorCode> = {
  AbortError: 'cancelled',
  NotAllowedError: 'permission',
  SecurityError: 'permission',
  NotFoundError: 'not-found',
  NotReadableError: 'changed',
  InvalidStateError: 'changed',
  NoModificationAllowedError: 'locked',
  InvalidModificationError: 'locked',
  QuotaExceededError: 'quota',
  TypeMismatchError: 'not-found',
}
export function toFsError(error: unknown): FsError {
  if (error instanceof FsError) return error
  const like =
    typeof error === 'object' && error !== null ? (error as { name?: unknown; message?: unknown }) : {}
  const name = typeof like.name === 'string' ? like.name : ''
  const message = typeof like.message === 'string' ? like.message : String(error)
  return new FsError(BY_NAME[name] ?? 'unknown', message, { cause: error })
}

/** `changed` = workspace files were added, removed, renamed or edited. false = only the index file / temporary files changed. */
export interface WatchEvent {
  renames: Array<{ from: FilePath; to: FilePath }>
  changed: boolean
}
export interface FileSystemProvider {
  readonly source: WorkspaceSource
  readonly capabilities: { writeIndex: boolean; watch: boolean }
  /** Never prompts. Sample: always 'granted'. */
  queryPermission(): Promise<PermissionState>
  /** May show Chrome's prompt → call ONLY from a click/keydown handler. */
  requestPermission(): Promise<PermissionState>
  scan(options?: ScanOptions): Promise<ScanResult>
  /** Fresh File every call (a File goes stale when the file changes on disk). Throws FsError 'not-found' | 'permission' | 'folder-missing'. */
  getFile(path: FilePath): Promise<File>
  /** Size + modified of one path, or null when it does not exist. */
  stat(path: FilePath): Promise<WorkspaceFile | null>
  readIndex(): Promise<{ text: string; stamp: FileStamp } | null>
  statIndex(): Promise<FileStamp | null>
  writeIndex(text: string): Promise<FileStamp>
  /** Keeps a copy of an index we are about to replace: writes `tree-of-understanding.<tag>.bak.tou`, returns its name. */
  backupIndex(text: string, tag: string): Promise<string>
  /** Copy an outside file INTO the workspace (default dir 'Inbox'); reuses an identical existing file instead of duplicating it. */
  importFile(file: File, dir?: string): Promise<WorkspaceFile>
  /** Path of a handle (e.g. dropped from Finder) when it lives inside this workspace, else null. */
  resolveHandle(handle: FileSystemHandle): Promise<FilePath | null>
  /** Folder: FileSystemObserver when available. Returns an unsubscribe function. */
  watch(listener: (event: WatchEvent) => void): () => void
  dispose(): void
}
