// src/lib/privacy/demo.ts — everything Demo mode derives ON TOP of the WorkspaceView (R11). Pure functions, no store.
// The view (store/view.ts) already removes private files and sets blurPreview / displayName; nothing here filters again.
import { splitPath } from '@/lib/model/paths'
import type { FileEntry, FilePath, WorkspaceFile, WorkspaceView } from '@/lib/model/types'

/* ── the student's name ── */
export interface Identity {
  name: string // sidebar, settings: 'Demo Student' in Demo mode
  greetingName: string // "Welcome back, {greetingName}.": the first name, or 'Demo Student' in Demo mode
  initial: string // avatar letter: 'D' in Demo mode
}
export function identityOf(view: Pick<WorkspaceView, 'demo' | 'displayName'>): Identity {
  const name = view.displayName.trim() || 'Student'
  return {
    name,
    greetingName: view.demo ? name : (name.split(/\s+/)[0] ?? name),
    initial: (Array.from(name)[0] ?? 'S').toUpperCase(),
  }
}

/* ── counts for the status bar, the sidebar card and Settings; all taken from the view, so they agree with every screen ── */
export interface DemoSummary {
  on: boolean
  privateCount: number // files marked private (all of them hidden right now when `on`)
  noteCount: number // visible files marked as personal notes (their previews are blurred right now when `on`)
  visibleFiles: number // files on disk that screens can show
}
export function demoSummary(view: Pick<WorkspaceView, 'demo' | 'files' | 'hiddenCount'>): DemoSummary {
  let privateCount = view.hiddenCount
  let noteCount = 0
  let visibleFiles = 0
  for (const f of view.files) {
    if (f.private) privateCount++
    if (f.note) noteCount++
    if (!f.missing) visibleFiles++
  }
  return { on: view.demo, privateCount, noteCount, visibleFiles }
}

/* ── previews: text that comes from a file's CONTENTS ── */
const FILLER = 'understandinggrowswhereideasconnect'
/** Same length, spaces, line breaks and punctuation; every letter and digit replaced. The original words cannot be recovered. */
export function redactText(text: string): string {
  let i = 0
  return text.replace(/[\p{L}\p{N}]/gu, (ch) => {
    const filler = FILLER[i++ % FILLER.length]!
    return /\p{N}/u.test(ch) ? '0' : ch === ch.toLowerCase() ? filler : filler.toUpperCase()
  })
}
/** Shown when a blurred file has no extracted text (an image, a scan, text not read yet). */
export const BLUR_PLACEHOLDER = redactText(
  'Notes for myself about this topic and how the ideas fit together.\nA second line with a few more thoughts to remember later.\nOne last short line.',
)
export interface DemoPreview {
  text: string // safe to put in the DOM: redacted when `blurred`
  blurred: boolean // render inside <BlurredPreview>, never as an image, iframe or thumbnail
}
/** Every preview body, search snippet and thumbnail goes through this before it is rendered. */
export function demoPreview(
  entry: Pick<FileEntry, 'blurPreview'> | undefined,
  text: string | null | undefined,
): DemoPreview {
  if (!entry?.blurPreview) return { text: text ?? '', blurred: false }
  return { text: text?.trim() ? redactText(text) : BLUR_PLACEHOLDER, blurred: true }
}
/** "Open", download, copy-text and drag-out are offered only when this is true (a blurred note would open unblurred,
 *  a password-locked file would skip its password). */
export function canOpenFile(
  entry: (Pick<FileEntry, 'blurPreview' | 'missing'> & { locked?: boolean }) | undefined,
): boolean {
  return !!entry && !entry.missing && !entry.blurPreview && !entry.locked
}

/* ── lists that do not come from the view (search hits, rename candidates, drag payloads, lab tables) ── */
export function filterVisible<T>(
  items: readonly T[],
  view: Pick<WorkspaceView, 'fileByPath'>,
  pathOf: (item: T) => FilePath,
): T[] {
  return items.filter((item) => view.fileByPath.has(pathOf(item)))
}
type RawState = {
  prefs: { demoMode: boolean }
  index: { files: Record<FilePath, { private?: boolean } | undefined> }
}
/** For code that holds a raw path (a drop, a URL parameter, a toast): true when Demo mode is hiding that file. */
export function isHiddenPath(state: RawState, path: FilePath): boolean {
  return state.prefs.demoMode && !!state.index.files[path]?.private
}
/** For code that holds a raw path (search snippets, suggestions): true while a password-locked file has not been
 *  unlocked in this tab, so its contents must not reach the screen. */
export function isFileContentLocked(
  state: {
    index: { files: Record<FilePath, { lock?: unknown } | undefined> }
    unlockedFiles: ReadonlySet<FilePath>
  },
  path: FilePath,
): boolean {
  return !!state.index.files[path]?.lock && !state.unlockedFiles.has(path)
}
/** The file name for a message, or null when Demo mode hides the file (say "a file" instead). */
export function safeFileName(state: RawState, path: FilePath): string | null {
  return isHiddenPath(state, path) ? null : splitPath(path).name
}
/** Route guard: the query string without `file=` when it points at a file Demo mode hides; null = leave the URL alone. */
export function withoutHiddenFile(
  search: string,
  view: Pick<WorkspaceView, 'demo' | 'fileByPath'>,
): string | null {
  if (!view.demo) return null
  const params = new URLSearchParams(search)
  const file = params.get('file')
  if (file === null || view.fileByPath.has(file)) return null
  params.delete('file')
  const rest = params.toString()
  return rest ? `?${rest}` : ''
}

/* ── recognising personal notes (a suggestion only: the flag is always set by the student) ── */
const NOTE_FOLDER = /^(my[ _-]?)?(notes?|journal|diary)$/i
const NOTE_WORD = /(^|[^a-z])(notes?|journal|diary|reflections?)([^a-z]|$)/i
export function looksLikePersonalNote(file: Pick<WorkspaceFile, 'path' | 'kind'>): boolean {
  if (file.kind !== 'markdown' && file.kind !== 'text') return false
  const { dir, base } = splitPath(file.path)
  return dir.split('/').some((segment) => NOTE_FOLDER.test(segment)) || NOTE_WORD.test(base)
}
/** Visible files that look like personal notes and are not marked yet, in path order. */
export function suggestNotes(view: Pick<WorkspaceView, 'files'>): FileEntry[] {
  return view.files.filter((f) => !f.note && !f.missing && looksLikePersonalNote(f))
}
