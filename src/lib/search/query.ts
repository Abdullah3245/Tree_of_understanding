// src/lib/search/query.ts — the query language: free text + `key:value` filter tokens. Pure; the query STRING is the
// single source of truth for search state (URL `?q=`), and the filter controls edit it through the helpers below.
//
//   query  := item (WS+ item)*
//   item   := ['-'] key ':' value        key ∈ type | kind | concept | map | is | rel | modified   (case-insensitive)
//           | ['-'] '"' chars '"'         exact phrase
//           | ['-'] word                  free-text word
//   value  := '"' chars '"' | bare        a value may list alternatives with commas: type:pdf,docx
//
// Same key twice = either value (OR), except `is:` where every token must hold. Different keys = all must hold (AND).
// A leading '-' excludes. An unknown key ("note:x", "10:30") is plain text. A quote that is never closed runs to the end.
import { terms } from '@/lib/search/tokenize'

export type FilterKey = 'type' | 'concept' | 'map' | 'is' | 'rel' | 'modified'
export const FILTER_KEYS: readonly FilterKey[] = ['type', 'concept', 'map', 'is', 'rel', 'modified']
const KEY_ALIAS: Record<string, FilterKey> = {
  type: 'type',
  kind: 'type',
  concept: 'concept',
  map: 'map',
  is: 'is',
  rel: 'rel',
  modified: 'modified',
}
export const IS_VALUES = ['starred', 'unlinked', 'linked', 'multi', 'private', 'note'] as const
export type IsValue = (typeof IS_VALUES)[number]

export interface FilterToken {
  key: FilterKey
  /** Alternatives, already unquoted and trimmed: `type:pdf,docx` → ['pdf', 'docx']. Never empty. */
  values: string[]
  negated: boolean
  start: number // span in `input`, [start, end)
  end: number
}
export interface TextTerm {
  text: string // as typed, without quotes and without the leading '-'
  phrase: boolean
  negated: boolean
  start: number
  end: number
}
export interface ParsedQuery {
  input: string
  filters: FilterToken[]
  terms: TextTerm[]
  /** True when a non-negated term yields at least one index term → the full-text engine is asked. */
  hasText: boolean
  /** True when the input ends inside a free-text word → that word is matched as a prefix ("as you type"). */
  open: boolean
}

const WS = /\s/
function readValue(input: string, from: number): { value: string; end: number } {
  // reads `bare` or `"quoted"` pieces up to the next whitespace: abc, "a b", "a b",c
  let i = from
  let value = ''
  while (i < input.length && !WS.test(input[i]!)) {
    if (input[i] === '"') {
      const close = input.indexOf('"', i + 1)
      value += input.slice(i + 1, close === -1 ? input.length : close)
      i = close === -1 ? input.length : close + 1
    } else {
      value += input[i]
      i++
    }
  }
  return { value, end: i }
}
/** Splits `a,"b c",d` on commas that are outside quotes. */
function splitAlternatives(raw: string): string[] {
  const out: string[] = []
  let current = ''
  let quoted = false
  for (const ch of raw) {
    if (ch === '"') quoted = !quoted
    else if (ch === ',' && !quoted) {
      out.push(current)
      current = ''
    } else current += ch
  }
  out.push(current)
  return out.map((v) => v.trim()).filter(Boolean)
}

export function parseQuery(input: string): ParsedQuery {
  const filters: FilterToken[] = []
  const textTerms: TextTerm[] = []
  let i = 0
  let open = false
  while (i < input.length) {
    if (WS.test(input[i]!)) {
      i++
      continue
    }
    const start = i
    const negated = input[i] === '-' && i + 1 < input.length && !WS.test(input[i + 1]!)
    if (negated) i++
    if (input[i] === '"') {
      const close = input.indexOf('"', i + 1)
      const end = close === -1 ? input.length : close + 1
      const text = input.slice(i + 1, close === -1 ? input.length : close).trim()
      if (text) textTerms.push({ text, phrase: true, negated, start, end })
      i = end
      continue
    }
    const key = /^([a-z]+):/i.exec(input.slice(i, i + 12))
    const filterKey = key ? KEY_ALIAS[key[1]!.toLowerCase()] : undefined
    if (filterKey) {
      const rawStart = i + key![0].length
      // keep the quotes while scanning so that commas inside quotes survive, then split
      let j = rawStart
      while (j < input.length && !WS.test(input[j]!)) {
        if (input[j] === '"') {
          const close = input.indexOf('"', j + 1)
          j = close === -1 ? input.length : close + 1
        } else j++
      }
      const values = splitAlternatives(input.slice(rawStart, j))
      if (values.length) filters.push({ key: filterKey, values, negated, start, end: j })
      i = j
      continue
    }
    const { value, end } = readValue(input, i)
    if (value) textTerms.push({ text: value, phrase: false, negated, start, end })
    open = end === input.length && !negated
    i = end
  }
  const hasText = textTerms.some((t) => !t.negated && terms(t.text).length > 0)
  return { input, filters, terms: textTerms, hasText, open }
}

/** Quotes a value when it contains whitespace, a comma or a quote (inner quotes are dropped). */
export function quoteValue(value: string): string {
  const clean = value.replaceAll('"', '').trim()
  return /[\s,]/.test(clean) ? `"${clean}"` : clean
}
export function formatFilter(key: FilterKey, values: readonly string[], negated = false): string {
  return `${negated ? '-' : ''}${key}:${values.map(quoteValue).join(',')}`
}
/** The free text of a query, as typed (phrases keep their quotes), without any filter token. */
export function freeText(parsed: ParsedQuery): string {
  return parsed.terms.map((t) => `${t.negated ? '-' : ''}${t.phrase ? `"${t.text}"` : t.text}`).join(' ')
}
function withoutSpans(input: string, spans: ReadonlyArray<{ start: number; end: number }>): string {
  let out = ''
  let at = 0
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    out += input.slice(at, s.start)
    at = s.end
  }
  return (out + input.slice(at)).replace(/\s+/g, ' ').trim()
}
/** Replaces every (non-negated) token of `key` by one token listing `values`; `[]` removes the filter. */
export function setFilter(input: string, key: FilterKey, values: readonly string[]): string {
  const parsed = parseQuery(input)
  const rest = withoutSpans(
    input,
    parsed.filters.filter((f) => f.key === key && !f.negated),
  )
  const clean = values.map((v) => v.trim()).filter(Boolean)
  if (!clean.length) return rest
  // `is:` values are independent conditions, so each one gets its own token
  const added = key === 'is' ? clean.map((v) => formatFilter(key, [v])).join(' ') : formatFilter(key, clean)
  return rest ? `${rest} ${added}` : added
}
/** Adds the value to the key's filter, or removes it when it is already there. */
export function toggleFilter(input: string, key: FilterKey, value: string): string {
  const current = filterValues(parseQuery(input), key)
  const has = current.some((v) => v.toLowerCase() === value.toLowerCase())
  return setFilter(
    input,
    key,
    has ? current.filter((v) => v.toLowerCase() !== value.toLowerCase()) : [...current, value],
  )
}
/** Removes exactly one token (a chip's ×). */
export function removeFilter(input: string, token: Pick<FilterToken, 'start' | 'end'>): string {
  return withoutSpans(input, [token])
}
/** Drops every filter token and keeps the free text. */
export function clearFilters(input: string): string {
  return withoutSpans(input, parseQuery(input).filters)
}
/** All non-negated values of a key, in order of appearance. */
export function filterValues(parsed: ParsedQuery, key: FilterKey): string[] {
  return parsed.filters.filter((f) => f.key === key && !f.negated).flatMap((f) => f.values)
}
