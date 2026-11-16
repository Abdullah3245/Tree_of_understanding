// src/lib/model/relations.ts — how an edge is read aloud. One place, so the map, the panels and the dialogs agree.
import { RELATION_LABELS, type ConceptEdge, type Id, type RelationLabel } from '@/lib/model/types'

export const isStandardLabel = (label: string): label is RelationLabel =>
  (RELATION_LABELS as readonly string[]).includes(label)

/** "Dijkstra — example of — Shortest Paths": the label describes `to` (the arrowhead end) relative to `from` (its parent). */
export function edgeSentence(
  edge: Pick<ConceptEdge, 'from' | 'to' | 'label'>,
  nameOf: (id: Id) => string,
  separator = ' — ',
): string {
  return [nameOf(edge.to), edge.label, nameOf(edge.from)].join(separator)
}
