// src/features/search/labels.ts — the words the filter UI uses (D15), in one place so the popover and the chips agree.
import type { FilterChip } from '@/lib/search'

export const FILTER_LABEL = {
  kind: 'File type',
  map: 'Map',
  concept: 'Concept',
  connections: 'Connections',
  modified: 'Modified',
  relationship: 'Relationship',
  starred: 'Starred only',
} as const

export const CONNECTION_OPTIONS = [
  { value: 'any', label: 'Any connection' },
  { value: 'linked', label: 'Linked to a concept' },
  { value: 'unlinked', label: 'Not yet linked' },
  { value: 'multi', label: 'Multiple concepts' },
] as const
export type ConnectionValue = (typeof CONNECTION_OPTIONS)[number]['value']

const IS_LABEL: Record<string, string> = {
  starred: 'Starred',
  unlinked: 'Not yet linked',
  linked: 'Linked to a concept',
  multi: 'Multiple concepts',
  private: 'Private',
  note: 'Personal note',
}
const KEY_LABEL: Record<string, string> = {
  type: FILTER_LABEL.kind,
  concept: FILTER_LABEL.concept,
  map: FILTER_LABEL.map,
  rel: FILTER_LABEL.relationship,
  modified: FILTER_LABEL.modified,
}

/** "File type: PDF, Word" · "Not yet linked" · "Not concept: Dijkstra" · "Modified: Nov 1 – Nov 10". */
export function chipText(chip: FilterChip): string {
  const { token } = chip
  if (token.key === 'is') {
    const values = token.values.map((v) => IS_LABEL[v.toLowerCase()] ?? v).join(', ')
    return token.negated ? `Not ${values.toLowerCase()}` : values
  }
  const rest = chip.label.slice(chip.label.indexOf(':') + 1).trim()
  const value = token.key === 'modified' ? prettyRange(rest) : rest
  const name = KEY_LABEL[token.key] ?? token.key
  return token.negated ? `Not ${name.toLowerCase()}: ${value}` : `${name}: ${value}`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function prettyDay(v: string): string {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v)
  return m ? `${MONTHS[Number(m[2]) - 1] ?? m[2]} ${Number(m[3])}, ${m[1]}` : v
}
function prettyRange(v: string): string {
  const span = /^(\S+)\.\.(\S+)$/.exec(v)
  return span ? `${prettyDay(span[1]!)} – ${prettyDay(span[2]!)}` : prettyDay(v)
}

const KIND_WORDS: Record<string, string> = {
  md: 'markdown',
  txt: 'text',
  doc: 'docx',
  word: 'docx',
  ppt: 'pptx',
  slides: 'pptx',
  powerpoint: 'pptx',
  img: 'image',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
}
/** "Word" / "doc" / "docx" → "docx", so the File type chips light up whichever word was typed. */
export function normalKind(value: string): string {
  const v = value.trim().toLowerCase()
  return KIND_WORDS[v] ?? v
}
