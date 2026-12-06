// src/lib/model/types.ts — the shared vocabulary. Types and constants only; this file imports nothing.

/* ── primitives ── */
export type Id = string // `${prefix}_${10 chars of [0-9a-z]}`: m_ map, c_ concept, e_ edge, u_ unit. Starter data uses readable ids ('c_bfs').
export type FilePath = string // workspace-relative POSIX path, NFC, no leading/trailing '/': 'Algorithms/Notes/BFS_shortest_paths.pdf'
export type IsoDate = string // new Date().toISOString()
export type EpochMs = number // File.lastModified

export const TOU_FORMAT = 'tou'
export const TOU_VERSION = 1
export const TOU_FILENAME = 'tree-of-understanding.tou' // at the workspace root
export const INBOX_DIR = 'Inbox' // outside files that are dropped or uploaded are copied here, once
export const RELATION_LABELS = [
  'related to',
  'part of',
  'requires',
  'example of',
  'similar to',
  'used for',
] as const
export type RelationLabel = (typeof RELATION_LABELS)[number]
export const DEFAULT_RELATION: RelationLabel = 'related to'
export const MAX_NAME_LENGTH = 60
export const MAX_DESCRIPTION_LENGTH = 240
export const MAX_LABEL_LENGTH = 60 // custom relationship labels (the dialog shows a 0/60 counter)

/* ── the index document: serialised verbatim as the .tou file ── */
export interface TouIndex {
  format: 'tou'
  version: 1
  workspaceName: string
  createdAt: IsoDate
  updatedAt: IsoDate // updatedAt is bumped by every change
  maps: ConceptMap[]
  concepts: Concept[]
  edges: ConceptEdge[]
  units: Unit[] // array order = display order (maps) and child order (concepts)
  files: Record<FilePath, FileRecord> // ONLY files that carry user data (a link or a flag), never every scanned file
}
export interface ConceptMap {
  id: Id
  name: string
  description: string
  icon: string /* lucide name */
  starred?: boolean /* favourite */
  share?: MapShare
}
/** Hard-coded feature: settings are saved, nothing is sent. Copied link = `${origin}${pathname}#/map/${id}?share=${token}`. */
export interface MapShare {
  enabled: boolean
  audience: 'link' | 'class'
  canEdit: boolean
  token: string
}
export interface Concept {
  id: Id
  mapId: Id
  name: string
  description: string
  x: number
  y: number /* node centre, map units, integers */
  unitId?: Id
}
/** Directed: the arrow runs from `from` (the broader / earlier idea = hierarchy parent of `to`) to `to`, arrowhead at `to`.
 *  The label describes `to`: { from: c_shortest, to: c_dijkstra, label: 'example of' } reads "Dijkstra — example of — Shortest Paths".
 *  No self-loop, both ends in `mapId`, at most one edge per unordered pair. */
export interface ConceptEdge {
  id: Id
  mapId: Id
  from: Id
  to: Id
  label: string
}
/** A collapsed unit renders as one cluster bubble (R8). */
export interface Unit {
  id: Id
  mapId: Id
  name: string
  collapsed: boolean
}
/** Value of TouIndex.files[path]. size + modified = the fingerprint that follows a rename (R4). Flags are written as `true` or omitted. */
export interface FileRecord {
  size: number
  modified: EpochMs
  links: FileLink[] // at most one per concept
  starred?: boolean
  private?: boolean // hidden on every screen in Demo mode
  note?: boolean // personal note: preview blurred in Demo mode
  lock?: FileLock // in-app password lock: preview, snippets and content search wait for the password. The file on disk is untouched.
}
/** A file's password, as a salted PBKDF2-SHA-256 hash only (never the password). Travels with the folder in the .tou. */
export interface FileLock {
  v: 1
  salt: string /* base64, 16 bytes */
  hash: string /* base64, 32 bytes */
  iterations: number
}
export interface FileLink {
  conceptId: Id
  label: string /* a RELATION_LABELS value or a custom label */
  createdAt: IsoDate
}

/* ── files on disk: produced by a scan, cached in IndexedDB, never written to .tou ── */
export type FileKind = 'pdf' | 'markdown' | 'text' | 'docx' | 'pptx' | 'image' | 'other'
export interface WorkspaceFile {
  path: FilePath
  name: string
  ext: string /* lower-case, no dot */
  kind: FileKind
  size: number
  modified: EpochMs
}
export interface FileStamp {
  size: number
  modified: EpochMs
}
export interface ScanResult {
  files: WorkspaceFile[] /* sorted by path */
  scannedAt: EpochMs
  durationMs: number
  truncated: boolean
}

/* ── workspace ── */
export type WorkspaceId = 'sample' | 'scale' | 'folder'
/** kind 'sample' = bundled virtual files (ids 'sample' and 'scale'); kind 'folder' = a real directory handle (id 'folder'). */
export interface WorkspaceSource {
  id: WorkspaceId
  kind: 'sample' | 'folder'
  name: string
}
export type ConnectionState =
  | 'connected' // files can be read; for a folder, readwrite permission is granted
  | 'needs-permission' // handle restored from IndexedDB but permission is 'prompt' → Reconnect needs one click
  | 'denied' // the user chose "Don't allow"
  | 'missing' // the folder was moved, renamed or deleted
export type SaveState =
  'saved' | 'pending' | 'saving' | 'local-only' /* safe in IndexedDB, .tou not written yet */ | 'error'

/* ── derived view: the ONLY shape screens read files from; Demo mode is applied while it is built ── */
export interface FileEntry extends WorkspaceFile {
  links: FileLink[]
  conceptIds: Id[]
  mapIds: Id[] // only links whose concept exists; mapIds = distinct maps of those concepts
  starred: boolean
  private: boolean
  note: boolean
  missing: boolean // has a record but no file on disk
  blurPreview: boolean // Demo mode && note
  hasLock: boolean // the file has a password lock (FileRecord.lock)
  locked: boolean // hasLock && not unlocked in this browser session: no preview, no snippets, no content search
}
export interface Hierarchy {
  parentOf: Map<Id, Id | null>
  childrenOf: Map<Id, Id[]>
  roots: Id[]
  depthOf: Map<Id, number>
}
export interface MapStats {
  concepts: number
  edges: number
  files: number /* distinct linked files */
  links: number /* file→concept links = Folders rows */
}
export interface WorkspaceView {
  demo: boolean
  displayName: string // 'Demo Student' in Demo mode, else Preferences.studentName
  files: FileEntry[]
  fileByPath: Map<FilePath, FileEntry> // every visible file, sorted by path; private files are absent in Demo mode
  filesByConcept: Map<Id, FileEntry[]>
  unlinked: FileEntry[]
  missing: FileEntry[]
  starred: FileEntry[]
  hiddenCount: number // private files removed by Demo mode
  maps: ConceptMap[] // display order: starred maps first, then document order
  mapById: Map<Id, ConceptMap>
  conceptById: Map<Id, Concept>
  unitById: Map<Id, Unit>
  conceptsByMap: Map<Id, Concept[]>
  edgesByMap: Map<Id, ConceptEdge[]>
  unitsByMap: Map<Id, Unit[]>
  fileCountByConcept: Map<Id, number>
  statsByMap: Map<Id, MapStats>
  hierarchyByMap: Map<Id, Hierarchy>
}

/* ── local-only state: IndexedDB, never in .tou ── */
export interface PasscodeRecord {
  algo: 'PBKDF2-SHA-256'
  iterations: number
  salt: string /* base64 */
  hash: string /* base64 */
}
/** Other areas may add fields, each with a default in DEFAULT_PREFERENCES (boot merges stored values over the defaults). */
export interface Preferences {
  version: 1
  studentName: string
  demoMode: boolean
  passcode: PasscodeRecord | null
  locked: boolean // persisted so a reload cannot skip the lock screen
  thisComputerOnly: boolean // setting only
  focusDepth: 1 | 2 | 'all'
  panelSizes: { sidebar: number; detail: number } /* px */
  lastRoute: string /* '/map/m_algorithms?concept=c_bfs' */
  helpSeen: boolean
  /* ── added by PLAN D12 (map, privacy, shell) ── */
  wheelMode: WheelMode // D11: 'auto' = plain wheel / two-finger scroll pans, Ctrl/⌘ + wheel and pinch zoom, line deltas zoom
  autoLockMinutes: AutoLockMinutes // 0 = never; only acts while a passcode is set (plan 50)
  sampleBannerDismissed: boolean // the "You're exploring a sample workspace" banner on Home (plan 60 §5)
  theme: ThemePreference // appearance; 'system' follows the OS light/dark setting (src/lib/theme.ts)
}
export type ThemePreference = 'system' | 'light' | 'dark'
export type WheelMode = 'auto' | 'zoom' | 'pan'
export type AutoLockMinutes = 0 | 1 | 5 | 15 | 30
export interface RecentEntry {
  path: FilePath
  openedAt: EpochMs
}
export interface Viewport {
  x: number
  y: number
  k: number
}
/** Per-workspace local state. */
export interface WorkspaceLocal {
  recent: RecentEntry[] // newest first, max 30
  viewports: Record<Id, Viewport> // pan/zoom per map
  expanded: Record<string, boolean> // Folders rows, key `${mapId}/${conceptId}`; absent = open
}
export const DEFAULT_PREFERENCES: Preferences = {
  version: 1,
  studentName: 'Jimmy Chen',
  demoMode: false,
  passcode: null,
  locked: false,
  thisComputerOnly: true,
  focusDepth: 1,
  panelSizes: { sidebar: 264, detail: 380 },
  lastRoute: '/',
  helpSeen: false,
  wheelMode: 'auto',
  autoLockMinutes: 5,
  sampleBannerDismissed: false,
  theme: 'system',
}
export const EMPTY_LOCAL: WorkspaceLocal = { recent: [], viewports: {}, expanded: {} }
