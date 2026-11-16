// src/lib/search/snippet.ts — result snippets and highlight ranges. Pure.
// `matched` is always the list of INDEX terms that MiniSearch reports for a hit (prefix and fuzzy expansions included),
// so a word is highlighted exactly when its index term is in that list.
import { processTerm } from '@/lib/search/tokenize'

export const SNIPPET_CHARS = 180
const LEAD_CHARS = 48 // context kept in front of the first highlighted word
const MAX_OCCURRENCES = 24 // per term

export type Range = [start: number, end: number] // [start, end) offsets into the string they belong to
export interface Snippet {
  text: string
  ranges: Range[]
}

const WORD_CHAR = /[\p{L}\p{N}]/u
// eslint-disable-next-line no-control-regex
const NON_ASCII = /[^\x00-\x7f]/

/** Lower-case and strip diacritics WITHOUT changing the length, so offsets stay valid for the original string. */
export function foldSameLength(text: string): string {
  if (!NON_ASCII.test(text)) return text.toLowerCase()
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (ch < '\u0080') {
      out += ch.toLowerCase()
      continue
    }
    if (ch === '’' || ch === '‘' || ch === 'ʼ') {
      out += "'"
      continue
    }
    const base = ch.normalize('NFKD')[0]!.toLowerCase()
    out += base.length === 1 ? base : ch
  }
  return out
}

interface Occurrence {
  start: number
  end: number
  term: number
}
function findOccurrences(folded: string, matched: readonly string[]): Occurrence[] {
  const out: Occurrence[] = []
  matched.forEach((term, termIndex) => {
    if (!term) return
    // "query" must also find "queries": search for the part both forms share
    const key = term.length > 3 && term.endsWith('y') ? term.slice(0, -1) : term
    let from = 0
    let found = 0
    while (found < MAX_OCCURRENCES) {
      const at = folded.indexOf(key, from)
      if (at === -1) break
      from = at + 1
      if (at > 0 && WORD_CHAR.test(folded[at - 1]!)) continue // not at the start of a word
      let end = at + key.length
      while (
        end < folded.length &&
        (WORD_CHAR.test(folded[end]!) ||
          (folded[end] === "'" && end + 1 < folded.length && WORD_CHAR.test(folded[end + 1]!)))
      )
        end++
      if (processTerm(folded.slice(at, end)) !== term) continue
      out.push({ start: at, end, term: termIndex })
      found++
    }
  })
  return out.sort((a, b) => a.start - b.start || b.end - a.end)
}
function mergeRanges(occurrences: readonly Occurrence[], offset: number, limit: number): Range[] {
  const ranges: Range[] = []
  for (const o of occurrences) {
    const start = o.start - offset
    const end = o.end - offset
    if (start < 0 || end > limit) continue
    const last = ranges.at(-1)
    if (last && start < last[1]) last[1] = Math.max(last[1], end)
    else ranges.push([start, end])
  }
  return ranges
}

/** Highlight ranges for a short string such as a file or concept name. */
export function highlightRanges(text: string, matched: readonly string[]): Range[] {
  if (!matched.length || !text) return []
  return mergeRanges(findOccurrences(foldSameLength(text), matched), 0, text.length)
}

/**
 * The passage of `text` that shows the most different matched terms, at most `maxChars` long, cut at word boundaries,
 * with "…" where it was cut. Without any match it is the beginning of the text.
 */
export function makeSnippet(text: string, matched: readonly string[], maxChars = SNIPPET_CHARS): Snippet {
  const flat = text.replace(/[\n\r\f\t]/g, ' ')
  if (!flat.trim()) return { text: '', ranges: [] }
  const occurrences = matched.length ? findOccurrences(foldSameLength(flat), matched) : []
  let from = 0
  if (occurrences.length) {
    // best window = the one that starts at an occurrence and holds the most distinct terms (earliest wins a tie)
    let best = 0
    let bestScore = -1
    for (let i = 0; i < occurrences.length; i++) {
      const limit = occurrences[i]!.start + maxChars - LEAD_CHARS
      const seen = new Set<number>()
      for (let j = i; j < occurrences.length && occurrences[j]!.end <= limit; j++)
        seen.add(occurrences[j]!.term)
      if (seen.size > bestScore) {
        bestScore = seen.size
        best = i
      }
    }
    const first = occurrences[best]!.start
    from = Math.max(0, first - LEAD_CHARS)
    // start where a line or a sentence begins inside the lead, else at the next whole word
    const lead = text.slice(from, first)
    const line = Math.max(lead.lastIndexOf('\n'), lead.lastIndexOf('\f'))
    const sentence = Math.max(lead.lastIndexOf('. '), lead.lastIndexOf('? '), lead.lastIndexOf('! '))
    if (line !== -1 || sentence !== -1) from += Math.max(line + 1, sentence + 2)
    else if (from > 0) from += lead.indexOf(' ') + 1
  }
  let to = Math.min(flat.length, from + maxChars)
  if (to < flat.length) {
    const space = flat.lastIndexOf(' ', to)
    if (space > from + maxChars / 2) to = space
  }
  const body = flat.slice(from, to).trimEnd()
  const prefix =
    from > 0 && !/[\n\f]/.test(text[from - 1]!) && !/[.?!] $/.test(flat.slice(from - 2, from)) ? '…' : ''
  const suffix = to < flat.length ? '…' : ''
  const ranges = mergeRanges(occurrences, from, body.length).map(([s, e]): Range => [
    s + prefix.length,
    e + prefix.length,
  ])
  return { text: prefix + body + suffix, ranges }
}
