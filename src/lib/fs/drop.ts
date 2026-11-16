// src/lib/fs/drop.ts — one drop pipeline for (a) file rows dragged inside the app and (c) files dragged in from Finder / Explorer.
import type { FilePath, WorkspaceFile } from '@/lib/model/types'
import type { FileSystemProvider } from '@/lib/fs/provider'

export const TOU_DRAG_MIME = 'application/x-tou-files' // payload: JSON string[] of FilePath
export type PendingFile = { status: 'inside'; path: FilePath } | { status: 'outside'; file: File }
export interface CollectedDrop {
  paths: FilePath[]
  handles: Array<Promise<FileSystemFileHandle | FileSystemDirectoryHandle | null>>
  files: File[]
}

export function setDragPaths(e: DragEvent, paths: FilePath[]): void {
  e.dataTransfer?.setData(TOU_DRAG_MIME, JSON.stringify(paths))
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'link'
}
/** For dragenter/dragover: is this something we can link? Sets the cursor. OS file drags only allow 'copy' reliably. */
export function acceptDrag(e: DragEvent): boolean {
  const types = e.dataTransfer?.types ?? []
  const internal = types.includes(TOU_DRAG_MIME),
    external = types.includes('Files')
  if (!internal && !external) return false
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = internal ? 'link' : 'copy'
  return true
}
/** MUST be called synchronously inside the drop handler (before any await): the DataTransfer is emptied when the handler returns. */
export function collectDrop(e: DragEvent): CollectedDrop {
  e.preventDefault()
  const dt = e.dataTransfer
  if (!dt) return { paths: [], handles: [], files: [] }
  const internal = dt.getData(TOU_DRAG_MIME)
  if (internal) {
    try {
      return {
        paths: (JSON.parse(internal) as unknown[]).filter((p): p is string => typeof p === 'string'),
        handles: [],
        files: [],
      }
    } catch {
      return { paths: [], handles: [], files: [] }
    }
  }
  const items = Array.from(dt.items).filter((i) => i.kind === 'file')
  const handles = items.map((i) =>
    typeof i.getAsFileSystemHandle === 'function' ? i.getAsFileSystemHandle() : Promise.resolve(null),
  )
  return { paths: [], handles, files: Array.from(dt.files) }
}
/** Inside the workspace → its path (linked in place, no copy). Outside → the File, to be imported once into Inbox/ after the user confirms. */
export async function resolveDrop(
  drop: CollectedDrop,
  provider: FileSystemProvider,
  scan: ReadonlyMap<FilePath, WorkspaceFile>,
): Promise<{ files: PendingFile[]; skippedFolders: number }> {
  const out: PendingFile[] = drop.paths.filter((p) => scan.has(p)).map((path) => ({ status: 'inside', path }))
  let skippedFolders = 0
  const handles = await Promise.all(drop.handles.map((h) => h.catch(() => null)))
  const byFingerprint = (f: File): FilePath | null => {
    const hits = [...scan.values()].filter(
      (w) => w.name === f.name && w.size === f.size && w.modified === f.lastModified,
    )
    return hits.length === 1 ? hits[0]!.path : null
  }
  for (const [i, handle] of handles.entries()) {
    if (handle?.kind === 'directory') {
      skippedFolders++
      continue
    }
    const file = handle ? await handle.getFile().catch(() => drop.files[i]) : drop.files[i]
    if (!file) continue
    if (!handle && file.size === 0 && file.type === '') {
      skippedFolders++
      continue
    } // a folder without handle support
    const path =
      (handle ? await provider.resolveHandle(handle).catch(() => null) : null) ?? byFingerprint(file)
    out.push(path ? { status: 'inside', path } : { status: 'outside', file })
  }
  const seen = new Set<string>()
  return {
    files: out.filter((f) => (f.status === 'inside' ? !seen.has(f.path) && !!seen.add(f.path) : true)),
    skippedFolders,
  }
}
