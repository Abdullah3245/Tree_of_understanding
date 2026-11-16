// src/lib/fs/scan.ts — recursive listing of a real directory handle with bounded concurrency.
import { comparePaths, toWorkspaceFile } from '@/lib/model/paths'
import type { FilePath, ScanResult, WorkspaceFile } from '@/lib/model/types'

export const SCAN_CONCURRENCY = 16 // measured: 522 files in ~35 ms at 8–64, 130–160 ms sequential (Chrome 157, APFS)
export const MAX_SCAN_FILES = 20_000
export const MAX_SCAN_DEPTH = 16
const SKIP_DIRS = new Set(['node_modules', '__pycache__', '$RECYCLE.BIN', 'System Volume Information'])
const SKIP_FILES = new Set(['Thumbs.db', 'desktop.ini', 'Icon\r'])
/** The Lab's R10 answer key (D21). It sits in the folder root for the Lab to read, but it is not course material. */
export const LAB_ANSWER_KEY = 'r10-expected.json'

/** Hidden entries, OS litter, Office lock files, Chrome swap files, every *.tou at the root and the Lab's answer key
 *  at the root are not workspace files. */
export function shouldSkip(name: string, kind: 'file' | 'directory', depth: number): boolean {
  if (name.startsWith('.') || name.startsWith('~$')) return true
  if (kind === 'directory') return SKIP_DIRS.has(name)
  if (SKIP_FILES.has(name) || name.endsWith('.crswap') || name.endsWith('.tmp')) return true
  return depth === 0 && (name.toLowerCase().endsWith('.tou') || name === LAB_ANSWER_KEY)
}

export function createPool(limit: number): <T>(task: () => Promise<T>) => Promise<T> {
  let active = 0
  const queue: Array<() => void> = []
  return (task) =>
    new Promise((resolve, reject) => {
      const run = () => {
        active++
        task()
          .then(resolve, reject)
          .finally(() => {
            active--
            queue.shift()?.()
          })
      }
      if (active < limit) run()
      else queue.push(run)
    })
}

export interface ScanOptions {
  signal?: AbortSignal
  onProgress?: (found: number) => void
  concurrency?: number
  maxFiles?: number
}
export interface ScanOutput {
  result: ScanResult
  fileHandles: Map<FilePath, FileSystemFileHandle>
  dirHandles: Map<string, FileSystemDirectoryHandle>
}

export async function scanDirectory(
  root: FileSystemDirectoryHandle,
  opts: ScanOptions = {},
): Promise<ScanOutput> {
  const started = performance.now()
  const pool = createPool(opts.concurrency ?? SCAN_CONCURRENCY)
  const max = opts.maxFiles ?? MAX_SCAN_FILES
  const files: WorkspaceFile[] = []
  const fileHandles = new Map<FilePath, FileSystemFileHandle>()
  const dirHandles = new Map<string, FileSystemDirectoryHandle>([['', root]])
  let truncated = false

  async function walk(dir: FileSystemDirectoryHandle, prefix: string, depth: number): Promise<void> {
    const pending: Promise<void>[] = []
    for await (const [rawName, handle] of dir.entries()) {
      if (opts.signal?.aborted) throw new DOMException('Scan aborted', 'AbortError')
      if (shouldSkip(rawName, handle.kind, depth)) continue
      const path = (prefix + rawName).normalize('NFC')
      if (handle.kind === 'directory') {
        if (depth + 1 >= MAX_SCAN_DEPTH) continue
        dirHandles.set(path, handle)
        pending.push(walk(handle, path + '/', depth + 1))
      } else {
        if (fileHandles.size >= max) {
          truncated = true
          continue
        }
        fileHandles.set(path, handle)
        pending.push(
          pool(() => handle.getFile()).then(
            (file) => {
              files.push(toWorkspaceFile(path, file.size, file.lastModified))
              if (files.length % 50 === 0) opts.onProgress?.(files.length)
            },
            () => {
              fileHandles.delete(path)
            }, // unreadable entry (permission, vanished mid-scan): skip it
          ),
        )
      }
    }
    await Promise.all(pending)
  }
  await walk(root, '', 0)
  files.sort((a, b) => comparePaths(a.path, b.path))
  opts.onProgress?.(files.length)
  return {
    result: { files, scannedAt: Date.now(), durationMs: Math.round(performance.now() - started), truncated },
    fileHandles,
    dirHandles,
  }
}
