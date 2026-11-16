// src/lib/fs/integrity.ts — R4 evidence: file count + SHA-256 of every file, before and after linking.
import type { FilePath, IsoDate } from '@/lib/model/types'
import type { FileSystemProvider } from '@/lib/fs/provider'
import { createPool } from '@/lib/fs/scan'

export const HASH_CONCURRENCY = 6 // measured: 522 files / 51.7 MB in 112–127 ms at 4–8, 600 ms sequential
export const FULL_HASH_LIMIT = 256 * 1024 * 1024 // larger files: hash the first and last 16 MB + size
const EDGE = 16 * 1024 * 1024

export interface IntegritySnapshot {
  takenAt: IsoDate
  fileCount: number
  totalBytes: number
  hashes: Record<FilePath, string>
  digest: string
}
export interface IntegrityDiff {
  identical: boolean
  added: FilePath[]
  removed: FilePath[]
  changed: FilePath[]
}

const hex = (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
export async function sha256Hex(data: Blob | string): Promise<string> {
  const bytes =
    typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(await data.arrayBuffer())
  return hex(await crypto.subtle.digest('SHA-256', bytes))
}
export async function hashFile(file: File): Promise<string> {
  if (file.size <= FULL_HASH_LIMIT) return sha256Hex(file)
  return (
    'partial:' +
    (await sha256Hex(new Blob([file.slice(0, EDGE), file.slice(file.size - EDGE), String(file.size)])))
  )
}
/** Lists the workspace again from disk (not from cache) and hashes every file. The .tou index itself is never part of a scan. */
export async function snapshotIntegrity(
  provider: FileSystemProvider,
  opts: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<IntegritySnapshot> {
  const scan = await provider.scan(opts.signal ? { signal: opts.signal } : {})
  const pool = createPool(HASH_CONCURRENCY)
  const hashes: Record<FilePath, string> = {}
  let done = 0
  await Promise.all(
    scan.files.map((f) =>
      pool(async () => {
        if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
        hashes[f.path] = await hashFile(await provider.getFile(f.path))
        opts.onProgress?.(++done, scan.files.length)
      }),
    ),
  )
  const lines = scan.files.map((f) => `${f.path}\t${f.size}\t${hashes[f.path]}\n`).join('')
  return {
    takenAt: new Date().toISOString(),
    fileCount: scan.files.length,
    totalBytes: scan.files.reduce((n, f) => n + f.size, 0),
    hashes,
    digest: await sha256Hex(lines),
  }
}
export function compareIntegrity(before: IntegritySnapshot, after: IntegritySnapshot): IntegrityDiff {
  const added = Object.keys(after.hashes)
    .filter((p) => !(p in before.hashes))
    .sort()
  const removed = Object.keys(before.hashes)
    .filter((p) => !(p in after.hashes))
    .sort()
  const changed = Object.keys(after.hashes)
    .filter((p) => p in before.hashes && before.hashes[p] !== after.hashes[p])
    .sort()
  return {
    identical: before.digest === after.digest && before.fileCount === after.fileCount,
    added,
    removed,
    changed,
  }
}
/** Every path whose bytes equal those of `path` (including itself). Length 1 = exactly one copy on disk. */
export function copiesOf(snapshot: IntegritySnapshot, path: FilePath): FilePath[] {
  const hash = snapshot.hashes[path]
  return hash
    ? Object.keys(snapshot.hashes)
        .filter((p) => snapshot.hashes[p] === hash)
        .sort()
    : []
}
