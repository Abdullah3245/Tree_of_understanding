// src/lib/search/tokenize.ts — the ONE tokeniser: used for the MiniSearch index, for queries, for snippets and for
// TF-IDF suggestions. Pure; no imports.

/** Bump when fold/tokenize/processTerm or the indexed fields change: saved indexes are then rebuilt from cached text. */
export const INDEX_VERSION = 1

/** Lower-case, strip diacritics, unify apostrophes. The result may differ in length from the input. */
export function fold(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[‘’ʼ]/g, "'")
}

const WORD = /[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu

/** Raw words of a text: runs of letters and digits; an apostrophe inside a word is kept ("dijkstra's"). */
export function tokenize(text: string): string[] {
  return fold(text).match(WORD) ?? []
}

/** Plural folding only (no verb stemming): paths → path, queries → query, classes → class, boxes → box. */
export function singular(word: string): string {
  const n = word.length
  if (n <= 3 || !word.endsWith('s')) return word
  if (word.endsWith('sses')) return word.slice(0, -2)
  if (word.endsWith('ies') && n > 4) return word.slice(0, -3) + 'y'
  if (/(?:x|ch|sh|zz)es$/.test(word)) return word.slice(0, -2)
  if (/(?:ss|us|is)$/.test(word)) return word
  return word.slice(0, -1)
}

/** Raw word → index term, or null to drop it: possessive removed, single letters and junk longer than 40 dropped. */
export function processTerm(raw: string): string | null {
  const word = raw.replace(/'s$/, '').replaceAll("'", '')
  if (word.length === 0 || word.length > 40) return null
  if (word.length === 1 && !/\p{N}/u.test(word)) return null
  return singular(word)
}

/** Index terms of a text, in order. */
export function terms(text: string): string[] {
  const out: string[] = []
  for (const raw of tokenize(text)) {
    const term = processTerm(raw)
    if (term) out.push(term)
  }
  return out
}

/** Words that carry no topic. Used by TF-IDF suggestions only — the search index keeps every word (phrases need them). */
export const STOP_WORDS: ReadonlySet<string> = new Set(
  (
    'a about above after again all also am an and any are as at be because been before being below between both but by ' +
    'can could did do doe doing done down during each either else even every few for from further get got had has have ' +
    'having he her here him his how however i if in into is it its itself just like made make many may me might more ' +
    'most much must my no nor not now of off often on once one only or other our out over own per same she should since ' +
    'so some such than that the their them then there these they this those three through thus to too two under until ' +
    'up upon us use used using very via was we were what when where whether which while who whom whose why will with ' +
    'within without would yet you your ' +
    // study boilerplate: says what kind of file it is, never what it is about
    'chapter course exercise figure handout homework hw lecture lec note page part problem question reading section ' +
    'sheet slide solution tutorial unit week worksheet'
  ).split(' '),
)

/** Terms for TF-IDF: index terms minus stop words and bare numbers. */
export function topicTerms(text: string): string[] {
  return terms(text).filter((t) => !STOP_WORDS.has(t) && !/^\d+$/.test(t))
}
