// scripts/lib/walk-folder.mjs — lists a folder exactly the way the app's scan does (src/lib/fs/scan.ts), with Node only.
// Shared by scripts/checksum.mjs and scripts/verify-dataset.mjs. No npm dependencies.
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

const SKIP_DIRS = new Set(['node_modules', '__pycache__', '$RECYCLE.BIN', 'System Volume Information'])
const SKIP_FILES = new Set(['Thumbs.db', 'desktop.ini', 'Icon\r'])
const MAX_DEPTH = 16

/** Same rule as shouldSkip() in src/lib/fs/scan.ts: hidden entries, OS litter, Office lock files, swap files, root *.tou. */
export function shouldSkip(name, kind, depth) {
  if (name.startsWith('.') || name.startsWith('~$')) return true
  if (kind === 'directory') return SKIP_DIRS.has(name)
  if (SKIP_FILES.has(name) || name.endsWith('.crswap') || name.endsWith('.tmp')) return true
  return depth === 0 && name.toLowerCase().endsWith('.tou')
}

/** Same order as comparePaths() in src/lib/model/paths.ts: case-insensitive first, then case-sensitive. */
export function comparePaths(a, b) {
  const x = a.toLowerCase()
  const y = b.toLowerCase()
  return x < y ? -1 : x > y ? 1 : a < b ? -1 : a > b ? 1 : 0
}

/**
 * @param {string} root absolute or relative folder
 * @returns {Promise<Array<{ path: string, abs: string, size: number, modified: number }>>} workspace-relative POSIX paths (NFC), sorted
 */
export async function walkFolder(root) {
  const out = []
  async function walk(dir, prefix, depth) {
    const entries = await fs.readdir(dir, { withFileTypes: true })
    for (const entry of entries) {
      const kind = entry.isDirectory() ? 'directory' : entry.isFile() ? 'file' : null
      if (!kind || shouldSkip(entry.name, kind, depth)) continue
      const abs = path.join(dir, entry.name)
      const rel = (prefix + entry.name).normalize('NFC')
      if (kind === 'directory') {
        if (depth + 1 < MAX_DEPTH) await walk(abs, rel + '/', depth + 1)
      } else {
        const stat = await fs.stat(abs)
        out.push({
          path: rel,
          abs,
          size: stat.size,
          modified: Math.round(stat.mtimeMs),
        })
      }
    }
  }
  await walk(path.resolve(root), '', 0)
  return out.sort((a, b) => comparePaths(a.path, b.path))
}

export const sha256Hex = (data) => createHash('sha256').update(data).digest('hex')

/**
 * The same snapshot as snapshotIntegrity() in src/lib/fs/integrity.ts: SHA-256 per file and a digest over the
 * sorted lines `path\tsize\thash\n`. The Lab page and this script therefore print the same digest for the same folder.
 */
export async function snapshotFolder(root) {
  const files = await walkFolder(root)
  const hashes = {}
  for (const f of files) hashes[f.path] = sha256Hex(await fs.readFile(f.abs))
  const lines = files.map((f) => `${f.path}\t${f.size}\t${hashes[f.path]}\n`).join('')
  return {
    takenAt: new Date().toISOString(),
    fileCount: files.length,
    totalBytes: files.reduce((n, f) => n + f.size, 0),
    hashes,
    digest: sha256Hex(lines),
  }
}
