// src/features/map/popovers/relation.ts — the relationship value behind RelationPicker: a standard label or a custom one.
import { MAX_LABEL_LENGTH, RELATION_LABELS } from '@/lib/model/types'

export const CUSTOM = '__custom__'

export interface RelationValue {
  choice: string // a RELATION_LABELS value or CUSTOM
  custom: string
}
export const relationOf = (label: string): RelationValue =>
  (RELATION_LABELS as readonly string[]).includes(label)
    ? { choice: label, custom: '' }
    : { choice: CUSTOM, custom: label }
export const labelOf = (v: RelationValue): string => (v.choice === CUSTOM ? v.custom.trim() : v.choice)
export const isValidRelation = (v: RelationValue): boolean => {
  const l = labelOf(v)
  return l.length > 0 && Array.from(l).length <= MAX_LABEL_LENGTH
}
