// src/features/home/fileHref.ts — where "open this file" goes from Home (plan 40 §8 fileHref, kept local to Home):
// a linked file opens in its first concept's map with the file panel (`?concept=&file=`); an unlinked one opens in the
// Library drawer (D20) of the given scope.
import type { FileEntry, WorkspaceView } from '@/lib/model/types'

export function fileHref(
  entry: Pick<FileEntry, 'path' | 'conceptIds'>,
  view: Pick<WorkspaceView, 'conceptById'>,
  fallbackScope: 'all' | 'recent' | 'unlinked' = 'all',
): string {
  const file = encodeURIComponent(entry.path)
  const concept = entry.conceptIds.map((id) => view.conceptById.get(id)).find((c) => !!c)
  return concept
    ? `/map/${concept.mapId}?concept=${concept.id}&file=${file}`
    : `/library/${fallbackScope}?file=${file}`
}

/** "{map} · {first concept}" or "{map} · Unlinked" / "Unlinked" for the recent list's second line. */
export function placeLine(
  entry: Pick<FileEntry, 'conceptIds'>,
  view: Pick<WorkspaceView, 'conceptById' | 'mapById'>,
): string {
  const concept = entry.conceptIds.map((id) => view.conceptById.get(id)).find((c) => !!c)
  if (!concept) return 'Unlinked'
  const map = view.mapById.get(concept.mapId)?.name
  return map ? `${map} · ${concept.name}` : concept.name
}
