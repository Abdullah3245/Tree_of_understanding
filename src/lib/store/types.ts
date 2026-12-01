// src/lib/store/types.ts — state shape and action signatures of the one app store (five slices).
import type { StateCreator } from 'zustand'
import type { PendingFile } from '@/lib/fs/drop'
import type {
  Concept,
  ConceptMap,
  ConnectionState,
  FileLock,
  FilePath,
  Id,
  IsoDate,
  MapShare,
  Preferences,
  SaveState,
  ScanResult,
  TouIndex,
  Viewport,
  WorkspaceFile,
  WorkspaceLocal,
  WorkspaceSource,
} from '@/lib/model/types'

export type { PendingFile }
export const HISTORY_LIMIT = 100
export const COALESCE_MS = 1000
export const RECENT_LIMIT = 30
export const TOAST_LIMIT = 3
export const TOAST_DURATION_MS = 6000

/** One undo step: `index` is the whole document as it was BEFORE the change (structurally shared, so it costs almost nothing). */
export interface HistoryEntry {
  id: number
  label: string
  index: TouIndex
  at: number
  coalesceKey?: string
}
export interface CommitOptions {
  toast?: string | false // default: the label; false = no toast (the step is still undoable)
  coalesceKey?: string // same key within COALESCE_MS → merged into the previous step
}
export interface Toast {
  id: number
  kind: 'success' | 'info' | 'error'
  message: string
  action?: 'undo' | 'redo' // show the button only while `historyId` is the top of `past` (undo) / `future` (redo)
  historyId?: number
  duration: number // ms; the Toaster pauses the timer on hover and focus
}
export type ToastInput = Omit<Toast, 'id' | 'duration'> & { duration?: number }
export interface ScanState {
  files: WorkspaceFile[] // sorted by path; a new array only when a scan or an import changes it
  byPath: Map<FilePath, WorkspaceFile>
  status: 'idle' | 'scanning' | 'error'
  scannedAt: number | null
  durationMs: number | null
  truncated: boolean
  fromCache: boolean
}

/** What the workspace controller is doing right now (WorkspaceGate, status bar). Plain data, set by lib/persist only. */
export interface WorkspaceActivity {
  kind: 'open' | 'rescan' // 'open' = a folder was just picked; 'rescan' = the mounted folder is listed again
  name: string // folder name ("School")
  phase: 'listing' | 'indexing' // listing = walking the folder; indexing = reading / creating the .tou and reconciling
  found: number // files listed so far (updated every 50 files)
  startedAt: number // performance.now() when the phase sequence started
}

export interface IndexSlice {
  index: TouIndex
  past: HistoryEntry[]
  future: HistoryEntry[]
  rev: number // +1 on every document change
  /** THE way to change the document. Returns false when the recipe changed nothing or this tab is read-only. */
  commit(label: string, recipe: (draft: TouIndex) => void, opts?: CommitOptions): boolean
  /** Housekeeping that is not a user action (rename re-key, fingerprint refresh): no history entry, no toast. */
  maintain(recipe: (draft: TouIndex) => void): boolean
  /** Replace the document and clear history (workspace opened, index reloaded from disk). */
  loadIndex(index: TouIndex): void
  /** Undoable replacement of the whole document (Reset workspace). */
  replaceIndex(label: string, index: TouIndex, opts?: CommitOptions): void
  undo(): boolean
  redo(): boolean

  createMap(input: { name: string; description?: string; icon?: string }): Id | null // null = nothing created
  updateMap(id: Id, patch: Partial<Pick<ConceptMap, 'name' | 'description' | 'icon'>>): void
  deleteMap(id: Id): void // cascades: its concepts, edges, units and every link to its concepts
  toggleMapStar(id: Id): void // favourites
  setMapShare(id: Id, patch: Partial<Omit<MapShare, 'token'>>): void // creates the token on first use

  createConcept(input: {
    mapId: Id
    name: string
    description?: string
    x: number
    y: number
    unitId?: Id
  }): Id | null
  updateConcept(id: Id, patch: Partial<Pick<Concept, 'name' | 'description'>>): void
  deleteConcept(id: Id): void // cascades: edges touching it, links to it
  moveConcept(id: Id, x: number, y: number): void // call ONCE at gesture end (R5); rounds to integers
  moveConcepts(moves: ReadonlyArray<{ id: Id; x: number; y: number }>): void // one undo step

  /** `from` = the broader / earlier concept (hierarchy parent), `to` = the concept the label describes: "to — label — from". */
  createEdge(input: { from: Id; to: Id; label?: string }): Id | null // null (+ info toast) for an existing pair
  updateEdge(id: Id, patch: { label: string }): void
  reverseEdge(id: Id): void
  deleteEdge(id: Id): void

  createUnit(input: { mapId: Id; name: string; conceptIds?: Id[] }): Id | null
  renameUnit(id: Id, name: string): void
  deleteUnit(id: Id): void // keeps the concepts, clears their unitId
  assignUnit(conceptIds: readonly Id[], unitId: Id | null): void
  setUnitCollapsed(id: Id, collapsed: boolean): void
  setAllUnitsCollapsed(mapId: Id, collapsed: boolean, exceptUnitId?: Id): void // "collapse all but one" (R8)

  linkFile(path: FilePath, conceptId: Id, label?: string): boolean // false + info toast when already linked
  linkFiles(paths: readonly FilePath[], conceptId: Id, label?: string): number // one undo step; number of new links
  unlinkFile(path: FilePath, conceptId: Id): void
  setLinkLabel(path: FilePath, conceptId: Id, label: string): void
  toggleFileStar(path: FilePath): void
  setFilePrivate(path: FilePath, value: boolean): void
  setFileNote(path: FilePath, value: boolean): void
  /** Sets (a hash from lib/privacy) or removes a file's password lock. One undo step with a toast. Use the actions in
   *  lib/privacy/fileLock.ts: they hash the password and check it before removing. */
  setFileLock(path: FilePath, lock: FileLock | null): boolean
  relinkFile(from: FilePath, to: FilePath): void // manual fix for a missing file; merges into an existing record
  forgetFile(path: FilePath): void // drop the record of a missing file
}

export interface WorkspaceSlice {
  booted: boolean
  readOnly: boolean // another tab holds the writer lock
  source: WorkspaceSource
  connection: ConnectionState
  scan: ScanState
  ambiguous: Record<FilePath, FilePath[]> // missing record → rename candidates the user may pick from
  renamed: Record<FilePath, FilePath> // outside renames followed since this workspace was mounted (old → new path)
  save: { state: SaveState; savedAt: number | null; error: string | null }
  externalChange: { diskUpdatedAt: IsoDate } | null // the .tou changed on disk while we hold unsaved edits
  activity: WorkspaceActivity | null // opening or re-listing a folder; null when idle
  local: WorkspaceLocal
  hydrate(payload: {
    source: WorkspaceSource
    index: TouIndex
    scan: ScanResult | null
    local: WorkspaceLocal
    prefs: Preferences
    connection: ConnectionState
  }): void
  setConnection(connection: ConnectionState): void
  setReadOnly(readOnly: boolean): void
  setScanStatus(status: ScanState['status']): void
  /** Stores a fresh listing and runs rename detection; returns the renames that were followed. Only files that are
   *  new since `previous` (default: the listing currently in the store, if any) can be a rename target. */
  setScan(
    result: ScanResult,
    fromCache?: boolean,
    previous?: readonly WorkspaceFile[] | null,
  ): Array<{ from: FilePath; to: FilePath }>
  upsertScanFiles(files: readonly WorkspaceFile[]): void // after an import
  setSave(patch: Partial<WorkspaceSlice['save']>): void
  setExternalChange(change: WorkspaceSlice['externalChange']): void
  setActivity(activity: WorkspaceActivity | null): void
  recordOpened(path: FilePath): void // recent files
  setViewport(mapId: Id, viewport: Viewport): void
  setExpanded(key: string, open: boolean): void
}

export interface PrefsSlice {
  prefs: Preferences
  setPrefs(patch: Partial<Preferences>): void
  setDemoMode(on: boolean): void
}

export interface UiSlice {
  toasts: Toast[] // at most TOAST_LIMIT, oldest first
  pushToast(toast: ToastInput): number
  dismissToast(id: number): void
  /** Password-locked files opened in THIS tab since it loaded: memory only, never saved. Emptied by a reload, by the
   *  workspace lock (⌘⇧L), by a workspace switch and by "Lock again". */
  unlockedFiles: ReadonlySet<FilePath>
  setFileUnlocked(path: FilePath, unlocked: boolean): void
  /** "Lock all again": returns how many files were unlocked. */
  relockAllFiles(): number
}

export interface SelectionSlice {
  linking: { paths: FilePath[] } | null // link mode ("+ Link to concept"): the next concept picked is the target
  /** Non-null = the relationship-label popover is open for this drop / pick. */
  pendingLink: { files: PendingFile[]; conceptId: Id; anchor: { x: number; y: number } | null } | null
  dropTarget: { kind: 'concept' | 'folder'; id: Id } | null // highlighted while a drag hovers (R7)
  lastLinked: { paths: FilePath[]; conceptId: Id; at: number } | null // drives the "NEW" badge; cleared by undo
  startLinking(paths: FilePath[]): void
  cancelLinking(): void
  proposeLink(files: PendingFile[], conceptId: Id, anchor?: { x: number; y: number } | null): void
  setDropTarget(target: SelectionSlice['dropTarget']): void
  markLinked(paths: FilePath[], conceptId: Id): void
}

export type AppState = IndexSlice & WorkspaceSlice & PrefsSlice & UiSlice & SelectionSlice
export type AppSlice<T> = StateCreator<AppState, [['zustand/subscribeWithSelector', never]], [], T>
