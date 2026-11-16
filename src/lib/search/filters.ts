// src/lib/search/filters.ts — turns the filter tokens of a parsed query into a predicate over FileEntry. Pure.
// Filters are evaluated on the main thread against the WorkspaceView, so links, stars and Demo mode are always current
// and never have to be copied into the full-text index.
import type { Concept, FileEntry, FileKind, Id, WorkspaceView } from '@/lib/model/types'
import { RELATION_LABELS } from '@/lib/model/types'
import {
  IS_VALUES,
  type FilterKey,
  type FilterToken,
  type IsValue,
  type ParsedQuery,
} from '@/lib/search/query'
import { fold } from '@/lib/search/tokenize'

const DAY = 86_400_000
const KIND_ALIAS: Record<string, FileKind> = {
  pdf: 'pdf',
  md: 'markdown',
  markdown: 'markdown',
  txt: 'text',
  text: 'text',
  doc: 'docx',
  docx: 'docx',
  word: 'docx',
  ppt: 'pptx',
  pptx: 'pptx',
  slides: 'pptx',
  powerpoint: 'pptx',
  image: 'image',
  img: 'image',
  picture: 'image',
  other: 'other',
}
export interface DateRange {
  from: number // inclusive, epoch ms
  to: number // exclusive
}
interface Side {
  kinds: Set<FileKind>
  exts: Set<string>
  conceptIds: Set<Id>
  mapIds: Set<Id>
  labels: string[] // folded
  flags: IsValue[]
  ranges: DateRange[]
  has: Set<FilterKey>
}
export interface ResolvedFilters {
  want: Side
  not: Side
  /** Tokens whose value matches nothing (unknown concept, map, kind of date, `is:` word). A wanted one makes the result empty. */
  invalid: FilterToken[]
  active: boolean // at least one filter token
  conceptById: ReadonlyMap<Id, Concept>
}
const emptySide = (): Side => ({
  kinds: new Set(),
  exts: new Set(),
  conceptIds: new Set(),
  mapIds: new Set(),
  labels: [],
  flags: [],
  ranges: [],
  has: new Set(),
})
/** Folded, single-spaced, every dash or hyphen variant (‐ ‑ ‒ – — ― −) unified to '-': `Bellman-Ford` finds `Bellman–Ford`. */
const clean = (s: string) =>
  fold(s)
    .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
const startOfDay = (t: number) => {
  const d = new Date(t)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/** `today | yesterday | week | month | year | 14d | 2026 | 2026-11 | 2026-11-03 | 2026-11-01..2026-11-10`, absolute forms also with `>` / `<`. */
export function parseDateValue(value: string, now: number): DateRange | null {
  const v = value.trim().toLowerCase()
  const today = startOfDay(now)
  if (v === 'today') return { from: today, to: Infinity }
  if (v === 'yesterday') return { from: startOfDay(today - 1), to: today }
  if (v === 'week') return { from: now - 7 * DAY, to: Infinity }
  if (v === 'month') return { from: now - 30 * DAY, to: Infinity }
  if (v === 'year') return { from: now - 365 * DAY, to: Infinity }
  const span = /^(\d{4}-\d{1,2}-\d{1,2})\.\.(\d{4}-\d{1,2}-\d{1,2})$/.exec(v)
  if (span) {
    const a = parseDateValue(span[1]!, now)
    const b = parseDateValue(span[2]!, now)
    return a && b && a.from < b.to ? { from: a.from, to: b.to } : null
  }
  const days = /^(\d{1,4})d$/.exec(v)
  if (days) return { from: now - Number(days[1]) * DAY, to: Infinity }
  const abs = /^([<>]?)(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/.exec(v)
  if (!abs) return null
  const [, op, y, m, d] = abs
  const year = Number(y)
  const month = m ? Number(m) - 1 : 0
  const day = d ? Number(d) : 1
  if (month < 0 || month > 11 || day < 1 || day > 31) return null
  const from = new Date(year, month, day).getTime()
  const to = d
    ? new Date(year, month, day + 1).getTime()
    : m
      ? new Date(year, month + 1, 1).getTime()
      : new Date(year + 1, 0, 1).getTime()
  if (op === '>') return { from, to: Infinity }
  if (op === '<') return { from: -Infinity, to: from }
  return { from, to }
}

function matchByName<T extends { id: Id; name: string }>(items: readonly T[], value: string): T[] {
  const v = clean(value)
  const byId = items.filter((it) => it.id === value)
  if (byId.length) return byId
  const exact = items.filter((it) => clean(it.name) === v)
  if (exact.length) return exact
  // otherwise: the name, or any word of it, starts with the value ("dij" → Dijkstra, "paths" → Shortest Paths)
  return items.filter((it) => {
    const name = clean(it.name)
    return name.startsWith(v) || name.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(v))
  })
}

export function resolveFilters(parsed: ParsedQuery, view: WorkspaceView, now: number): ResolvedFilters {
  const out: ResolvedFilters = {
    want: emptySide(),
    not: emptySide(),
    invalid: [],
    active: parsed.filters.length > 0,
    conceptById: view.conceptById,
  }
  const allConcepts = [...view.conceptById.values()]
  // maps first: a wanted map narrows which concepts a `concept:` value can mean
  const order = [...parsed.filters].sort((a, b) => Number(b.key === 'map') - Number(a.key === 'map'))
  for (const token of order) {
    const side = token.negated ? out.not : out.want
    let hit = false
    for (const value of token.values) {
      switch (token.key) {
        case 'type': {
          const v = value.toLowerCase().replace(/^\./, '')
          const kind = KIND_ALIAS[v]
          if (kind) side.kinds.add(kind)
          else side.exts.add(v)
          hit = true
          break
        }
        case 'map': {
          const maps = matchByName(view.maps, value)
          for (const m of maps) side.mapIds.add(m.id)
          hit ||= maps.length > 0
          break
        }
        case 'concept': {
          const pool =
            !token.negated && out.want.mapIds.size
              ? allConcepts.filter((c) => out.want.mapIds.has(c.mapId))
              : allConcepts
          const concepts = matchByName(pool, value)
          for (const c of concepts) side.conceptIds.add(c.id)
          hit ||= concepts.length > 0
          break
        }
        case 'rel': {
          const v = clean(value)
          if (v) side.labels.push(v)
          hit ||= v.length > 0
          break
        }
        case 'is': {
          const v = value.toLowerCase() as IsValue
          if (IS_VALUES.includes(v)) {
            side.flags.push(v)
            hit = true
          }
          break
        }
        case 'modified': {
          const range = parseDateValue(value, now)
          if (range) side.ranges.push(range)
          hit ||= range !== null
          break
        }
      }
    }
    side.has.add(token.key)
    if (!hit) out.invalid.push(token)
  }
  return out
}

const labelMatches = (label: string, wanted: readonly string[]) => {
  const l = clean(label)
  return wanted.some((w) => l === w || l.startsWith(w))
}
function flagHolds(file: FileEntry, flag: IsValue): boolean {
  switch (flag) {
    case 'starred':
      return file.starred
    case 'unlinked':
      return file.conceptIds.length === 0
    case 'linked':
      return file.conceptIds.length > 0
    case 'multi':
      return file.conceptIds.length > 1
    case 'private':
      return file.private
    case 'note':
      return file.note
  }
}
/** `concept:`, `map:` and `rel:` must hold for the SAME link: concept:Dijkstra rel:"example of" = linked to Dijkstra as an example. */
function linkMatches(file: FileEntry, side: Side, f: ResolvedFilters): boolean {
  return file.links.some(
    (l) =>
      (!side.has.has('concept') || side.conceptIds.has(l.conceptId)) &&
      (!side.has.has('map') || side.mapIds.has(f.conceptById.get(l.conceptId)?.mapId ?? '')) &&
      (!side.has.has('rel') || labelMatches(l.label, side.labels)),
  )
}

export function matchesFilters(file: FileEntry, f: ResolvedFilters): boolean {
  if (!f.active) return true
  const { want, not } = f
  if (f.invalid.some((t) => !t.negated)) return false
  if (want.has.has('type') && !want.kinds.has(file.kind) && !want.exts.has(file.ext)) return false
  if (not.kinds.has(file.kind) || not.exts.has(file.ext)) return false
  for (const flag of want.flags) if (!flagHolds(file, flag)) return false
  for (const flag of not.flags) if (flagHolds(file, flag)) return false
  const inRange = (r: DateRange) => file.modified >= r.from && file.modified < r.to
  if (want.has.has('modified') && !want.ranges.some(inRange)) return false
  if (not.ranges.some(inRange)) return false
  if ((want.has.has('concept') || want.has.has('map') || want.has.has('rel')) && !linkMatches(file, want, f))
    return false
  if (not.conceptIds.size && file.conceptIds.some((c) => not.conceptIds.has(c))) return false
  if (not.mapIds.size && file.mapIds.some((m) => not.mapIds.has(m))) return false
  if (not.labels.length && file.links.some((l) => labelMatches(l.label, not.labels))) return false
  return true
}

/* ── what the filter controls offer ── */
export const KIND_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'pdf', label: 'PDF' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'docx', label: 'Word' },
  { value: 'pptx', label: 'Slides' },
  { value: 'text', label: 'Text' },
  { value: 'image', label: 'Image' },
  { value: 'other', label: 'Other' },
]
export const MODIFIED_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'Past 7 days' },
  { value: 'month', label: 'Past 30 days' },
  { value: 'year', label: 'Past year' },
]
/** The six standard labels, then every custom label in use, A–Z. */
export function relationOptions(view: WorkspaceView): string[] {
  const custom = new Set<string>()
  for (const file of view.files)
    for (const l of file.links)
      if (!(RELATION_LABELS as readonly string[]).includes(l.label)) custom.add(l.label)
  return [...RELATION_LABELS, ...[...custom].sort((a, b) => a.localeCompare(b))]
}

const KEY_LABEL: Record<FilterKey, string> = {
  type: 'Kind',
  concept: 'Concept',
  map: 'Map',
  is: 'Is',
  rel: 'Relationship',
  modified: 'Modified',
}
export interface FilterChip {
  token: FilterToken
  label: string // "Kind: PDF, Word" · "Not concept: Dijkstra"
  invalid: boolean
}
/** One chip per token, in the order typed. */
export function filterChips(parsed: ParsedQuery, resolved: ResolvedFilters): FilterChip[] {
  const pretty = (key: FilterKey, value: string) => {
    if (key === 'type')
      return KIND_OPTIONS.find((o) => o.value === KIND_ALIAS[value.toLowerCase()])?.label ?? value
    if (key === 'modified')
      return MODIFIED_OPTIONS.find((o) => o.value === value.toLowerCase())?.label ?? value
    return value
  }
  return parsed.filters.map((token) => {
    const name = KEY_LABEL[token.key]
    const values = token.values.map((v) => pretty(token.key, v)).join(', ')
    return {
      token,
      label: token.negated ? `Not ${name.toLowerCase()}: ${values}` : `${name}: ${values}`,
      invalid: resolved.invalid.includes(token),
    }
  })
}
