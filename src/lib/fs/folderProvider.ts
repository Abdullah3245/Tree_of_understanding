// src/lib/fs/folderProvider.ts — the real folder, through the File System Access API (desktop Chrome/Edge).
import { joinPath, normalizePath, splitPath, toWorkspaceFile } from '@/lib/model/paths'
import { INBOX_DIR, TOU_FILENAME, type FilePath, type FileStamp } from '@/lib/model/types'
import { FsError, toFsError, type FileSystemProvider, type WatchEvent } from '@/lib/fs/provider'
import { scanDirectory, shouldSkip, type ScanOptions } from '@/lib/fs/scan'
import { sha256Hex } from '@/lib/fs/integrity'

export const PICKER_ID = 'tou-workspace'
export function isFolderAccessSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function'
}
/** Must run inside a click handler. Rejects with FsError 'cancelled' when the user closes the picker (or picks a blocked folder). */
export async function pickFolder(): Promise<FileSystemDirectoryHandle> {
  if (!window.showDirectoryPicker) throw new FsError('unsupported', 'This browser cannot open folders.')
  try {
    return await window.showDirectoryPicker({ id: PICKER_ID, mode: 'readwrite', startIn: 'documents' })
  } catch (e) {
    throw toFsError(e)
  }
}

export function createFolderProvider(root: FileSystemDirectoryHandle): FileSystemProvider {
  let fileHandles = new Map<FilePath, FileSystemFileHandle>()
  let dirHandles = new Map<string, FileSystemDirectoryHandle>([['', root]])
  let observer: FileSystemObserver | null = null

  const guard = async <T>(work: () => Promise<T>): Promise<T> => {
    try {
      return await work()
    } catch (e) {
      throw toFsError(e)
    }
  }
  async function dirAt(dir: string, create = false): Promise<FileSystemDirectoryHandle> {
    const known = dirHandles.get(dir)
    if (known) return known
    let handle = root
    let prefix = ''
    for (const part of dir.split('/').filter(Boolean)) {
      prefix = prefix ? `${prefix}/${part}` : part
      handle = dirHandles.get(prefix) ?? (await handle.getDirectoryHandle(part, { create }))
      dirHandles.set(prefix, handle)
    }
    return handle
  }
  async function handleAt(path: FilePath): Promise<FileSystemFileHandle> {
    const known = fileHandles.get(path)
    if (known) return known
    const { dir, name } = splitPath(path)
    const handle = await (await dirAt(dir)).getFileHandle(name)
    fileHandles.set(path, handle)
    return handle
  }
  const stampOf = (file: File): FileStamp => ({ size: file.size, modified: file.lastModified })
  async function writeText(name: string, text: string): Promise<FileStamp> {
    const handle = await root.getFileHandle(name, { create: true })
    const writable = await handle.createWritable() // Chrome writes to a .crswap temp file and swaps it in on close()
    try {
      await writable.write(text)
      await writable.close()
    } catch (e) {
      await writable.abort().catch(() => undefined)
      throw e
    }
    return stampOf(await handle.getFile())
  }
  async function indexHandle(): Promise<FileSystemFileHandle | null> {
    try {
      return await root.getFileHandle(TOU_FILENAME)
    } catch (e) {
      if (toFsError(e).code === 'not-found') return null
      throw e
    }
  }

  return {
    source: { id: 'folder', kind: 'folder', name: root.name },
    capabilities: { writeIndex: true, watch: typeof FileSystemObserver !== 'undefined' },
    queryPermission: () => root.queryPermission({ mode: 'readwrite' }),
    requestPermission: () => guard(() => root.requestPermission({ mode: 'readwrite' })),

    scan: (options?: ScanOptions) =>
      guard(async () => {
        const out = await scanDirectory(root, options)
        fileHandles = out.fileHandles
        dirHandles = out.dirHandles
        return out.result
      }),
    getFile: (path) =>
      guard(async () => {
        try {
          return await (await handleAt(path)).getFile()
        } catch (e) {
          fileHandles.delete(path) // stale handle (renamed/deleted): retry once from the root
          if (toFsError(e).code !== 'not-found') throw e
          return await (await handleAt(path)).getFile()
        }
      }),
    stat: (path) =>
      guard(async () => {
        try {
          const file = await (await handleAt(path)).getFile()
          return toWorkspaceFile(path, file.size, file.lastModified)
        } catch (e) {
          fileHandles.delete(path)
          if (toFsError(e).code === 'not-found') return null
          throw e
        }
      }),

    readIndex: () =>
      guard(async () => {
        const handle = await indexHandle()
        if (!handle) return null
        const file = await handle.getFile()
        return { text: await file.text(), stamp: stampOf(file) }
      }),
    statIndex: () =>
      guard(async () => {
        const handle = await indexHandle()
        return handle ? stampOf(await handle.getFile()) : null
      }),
    writeIndex: (text) => guard(() => writeText(TOU_FILENAME, text)),
    backupIndex: (text, tag) =>
      guard(async () => {
        const name = TOU_FILENAME.replace(/\.tou$/, `.${tag}.bak.tou`)
        await writeText(name, text)
        return name
      }),

    importFile: (file, dir = INBOX_DIR) =>
      guard(async () => {
        const target = await dirAt(normalizePath(dir), true)
        const { base, ext } = splitPath(file.name)
        for (let n = 1; n < 1000; n++) {
          const name = n === 1 ? file.name : `${base} (${n})${ext ? '.' + ext : ''}`
          const path = joinPath(dir, name)
          let existing: File | null = null
          try {
            existing = await (await target.getFileHandle(name)).getFile()
          } catch (e) {
            if (toFsError(e).code !== 'not-found') throw e
          }
          if (existing) {
            // identical bytes already there → reuse it: importing twice never makes a second copy
            if (existing.size === file.size && (await sameBytes(existing, file)))
              return toWorkspaceFile(path, existing.size, existing.lastModified)
            continue
          }
          const handle = await target.getFileHandle(name, { create: true })
          const writable = await handle.createWritable()
          await writable.write(file)
          await writable.close()
          fileHandles.set(path, handle)
          const written = await handle.getFile()
          return toWorkspaceFile(path, written.size, written.lastModified)
        }
        throw new FsError('unknown', `Too many files named ${file.name}`)
      }),

    resolveHandle: (handle) =>
      guard(async () => {
        const parts = await root.resolve(handle)
        if (!parts || parts.length === 0 || handle.kind !== 'file') return null
        if (parts.some((name, i) => shouldSkip(name, i === parts.length - 1 ? 'file' : 'directory', i)))
          return null
        return normalizePath(parts.join('/'))
      }),

    watch(listener: (event: WatchEvent) => void) {
      if (typeof FileSystemObserver === 'undefined') return () => undefined
      let timer: ReturnType<typeof setTimeout> | undefined
      let renames: WatchEvent['renames'] = []
      let changed = false
      // Our own index writes (the .tou and Chrome's .crswap swap file) and hidden files are not workspace changes.
      const ignorable = (parts: string[] | null) =>
        !!parts &&
        parts.length > 0 &&
        parts.some((name, i) => shouldSkip(name, i === parts.length - 1 ? 'file' : 'directory', i))
      observer = new FileSystemObserver((records) => {
        for (const r of records) {
          if (
            !ignorable(r.relativePathComponents) ||
            (r.type === 'moved' && !ignorable(r.relativePathMovedFrom))
          )
            changed = true
          if (r.type === 'moved' && r.relativePathMovedFrom)
            renames.push({
              from: normalizePath(r.relativePathMovedFrom.join('/')),
              to: normalizePath(r.relativePathComponents.join('/')),
            })
        }
        clearTimeout(timer)
        timer = setTimeout(() => {
          const event = { renames, changed }
          renames = []
          changed = false
          listener(event)
        }, 400)
      })
      observer.observe(root, { recursive: true }).catch(() => undefined)
      return () => {
        clearTimeout(timer)
        observer?.disconnect()
        observer = null
      }
    },
    dispose() {
      observer?.disconnect()
      observer = null
      fileHandles.clear()
      dirHandles.clear()
    },
  }
}

async function sameBytes(a: Blob, b: Blob): Promise<boolean> {
  return a.size === b.size && (await sha256Hex(a)) === (await sha256Hex(b))
}
