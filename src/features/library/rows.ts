// src/features/library/rows.ts — the Library table's row model and row text (kept apart from the components).
import { formatBytes, kindLabel } from '@/lib/format'
import { splitPath } from '@/lib/model/paths'
import type { FileEntry } from '@/lib/model/types'
import type { FileHit } from '@/lib/search'

export type LibraryScope = 'all' | 'recent' | 'unlinked'
export type Density = 'comfortable' | 'compact'
export type TableRow =
  { kind: 'group'; key: string; label: string; count: number } | { kind: 'file'; key: string; hit: FileHit }

export const HEADER_HEIGHT = 40

/** "{KIND} · {size} · {folder}" (PLAN D20). */
export function fileMeta(entry: Pick<FileEntry, 'kind' | 'size' | 'path'>): string {
  const folder = splitPath(entry.path).dir
  return [kindLabel(entry.kind), formatBytes(entry.size), folder || 'Top folder'].join(' · ')
}
