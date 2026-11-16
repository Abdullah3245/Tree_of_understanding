// src/lib/fs/reconcile.ts — pure. Keeps file records attached to files that were renamed or moved outside the app (R4).
import { splitPath } from '@/lib/model/paths'
import type { FilePath, FileRecord, TouIndex, WorkspaceFile } from '@/lib/model/types'

export interface ReconcilePlan {
  renames: Array<{ from: FilePath; to: FilePath }> // record key changes
  stamps: FilePath[] // records whose file changed in place → refresh size/modified
  missing: FilePath[] // records with no file and no acceptable match (includes the ambiguous ones)
  ambiguous: Record<FilePath, FilePath[]> // missing record → candidates the user may pick from
}
export const MTIME_TOLERANCE_MS = 2000 // FAT/exFAT store 2 s resolution; cloud sync tools round too

function bigrams(s: string): Map<string, number> {
  const out = new Map<string, number>()
  const t = s.toLowerCase()
  for (let i = 0; i < t.length - 1; i++) out.set(t.slice(i, i + 2), (out.get(t.slice(i, i + 2)) ?? 0) + 1)
  return out
}
/** Dice coefficient on character bigrams, 0..1. */
export function nameSimilarity(a: string, b: string): number {
  if (a === b) return 1
  const A = bigrams(a),
    B = bigrams(b)
  let total = 0,
    shared = 0
  for (const n of A.values()) total += n
  for (const [g, n] of B) {
    total += n
    shared += Math.min(n, A.get(g) ?? 0)
  }
  return total === 0 ? 0 : (2 * shared) / total
}
export function matchScore(recordPath: FilePath, record: FileRecord, candidate: WorkspaceFile): number {
  const a = splitPath(recordPath),
    b = splitPath(candidate.path)
  return (
    (candidate.modified === record.modified ? 2 : 0) +
    (a.ext === b.ext ? 4 : 0) +
    (a.dir === b.dir ? 3 : 0) +
    3 * nameSimilarity(a.base, b.base)
  )
}

/**
 * Plans how the index follows the folder after a listing.
 *
 * A record whose file vanished follows a file with the same size and modified date (±2 s) only when that match is
 * unambiguous: exactly one such file appeared since the previous listing (`previous`; null = unknown, e.g. the first
 * listing of a folder, when every unrecorded file counts as new), and no other vanished record fits it too. A file
 * that was already listed is never a rename target: a Finder duplicate (⌘D keeps size and modified date) or an older
 * copy must not steal the links of the file that actually moved. Name similarity never picks between candidates,
 * because a duplicate is named after the original; it only orders the list the user picks from (`ambiguous`).
 * Candidates that keep the record's extension win over ones that do not (a duplicate keeps it too, so this never
 * helps a copy win).
 */
export function planReconcile(
  records: Record<FilePath, FileRecord>,
  scan: readonly WorkspaceFile[],
  previous: ReadonlySet<FilePath> | null = null,
): ReconcilePlan {
  const onDisk = new Map(scan.map((f) => [f.path, f]))
  const plan: ReconcilePlan = { renames: [], stamps: [], missing: [], ambiguous: {} }
  const lost: FilePath[] = []
  for (const path of Object.keys(records).sort()) {
    const file = onDisk.get(path),
      rec = records[path]!
    if (!file) lost.push(path)
    else if (file.size !== rec.size || file.modified !== rec.modified) plan.stamps.push(path)
  }
  if (!lost.length) return plan

  // candidates = files on disk that carry no record, bucketed by size
  const bySize = new Map<number, WorkspaceFile[]>()
  for (const f of scan) if (!(f.path in records)) bySize.set(f.size, [...(bySize.get(f.size) ?? []), f])
  const fits = (rec: FileRecord, f: WorkspaceFile) =>
    f.size === rec.size && Math.abs(f.modified - rec.modified) <= MTIME_TOLERANCE_MS
  const isNew = (f: WorkspaceFile) => !previous || !previous.has(f.path)

  for (const path of lost) {
    const rec = records[path]!
    const ranked = (bySize.get(rec.size) ?? [])
      .filter((f) => fits(rec, f))
      .map((f) => ({ f, score: matchScore(path, rec, f) }))
      .sort((x, y) => y.score - x.score || (x.f.path < y.f.path ? -1 : 1))
    if (!ranked.length) {
      plan.missing.push(path)
      continue
    }
    const ext = splitPath(path).ext
    const fresh = ranked.filter((c) => isNew(c.f))
    const sameExt = fresh.filter((c) => splitPath(c.f.path).ext === ext)
    const pool = sameExt.length ? sameExt : fresh
    const target = pool.length === 1 ? pool[0]!.f : null
    // the match must be unique from the other side too: no other vanished record fits the same file
    const rival = target && lost.some((p) => p !== path && fits(records[p]!, target))
    if (target && !rival) plan.renames.push({ from: path, to: target.path })
    else {
      plan.missing.push(path)
      // new files first (the likely move), then older look-alikes the user may still choose
      plan.ambiguous[path] = [...fresh, ...ranked.filter((c) => !isNew(c.f))].map((c) => c.f.path)
    }
  }
  return plan
}

/** Mutates an Immer draft (or a plain copy). */
export function applyReconcile(
  index: TouIndex,
  plan: ReconcilePlan,
  onDisk: ReadonlyMap<FilePath, WorkspaceFile>,
): void {
  for (const { from, to } of plan.renames) {
    const rec = index.files[from],
      file = onDisk.get(to)
    if (!rec || !file || index.files[to]) continue
    index.files[to] = { ...rec, size: file.size, modified: file.modified }
    delete index.files[from]
  }
  for (const path of plan.stamps) {
    const rec = index.files[path],
      file = onDisk.get(path)
    if (rec && file) {
      rec.size = file.size
      rec.modified = file.modified
    }
  }
}
