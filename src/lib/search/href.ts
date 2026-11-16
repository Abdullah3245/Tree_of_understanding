// src/lib/search/href.ts — where a search result leads (plan 40 §8).
import type { Concept, FileEntry, WorkspaceView } from '@/lib/model/types'

const enc = encodeURIComponent

/** A linked file opens beside its first concept on the map; an unlinked one opens in the Library drawer. */
export function fileHref(entry: FileEntry, view: WorkspaceView): string {
  const first = entry.conceptIds.map((id) => view.conceptById.get(id)).find(Boolean)
  return first
    ? `/map/${first.mapId}?concept=${first.id}&file=${enc(entry.path)}`
    : `/library/all?file=${enc(entry.path)}`
}

export function conceptHref(concept: Pick<Concept, 'id' | 'mapId'>): string {
  return `/map/${concept.mapId}?concept=${concept.id}`
}
