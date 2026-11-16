// src/features/linking/relationship.ts — the relationship choice model behind RelationshipChoices.
import { MAX_LABEL_LENGTH, type RELATION_LABELS } from '@/lib/model/types'

export const CUSTOM = '__custom__'
export type Choice = (typeof RELATION_LABELS)[number] | typeof CUSTOM

/** The label to save, or null while "Custom label" is chosen and empty / too long. */
export function resolveLabel(choice: Choice, custom: string): string | null {
  if (choice !== CUSTOM) return choice
  const text = custom.replace(/\s+/g, ' ').trim()
  if (!text || Array.from(text).length > MAX_LABEL_LENGTH) return null
  return text
}
