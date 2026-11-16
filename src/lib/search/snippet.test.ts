import { describe, expect, it } from 'vitest'
import { highlightRanges, makeSnippet } from '@/lib/search/snippet'

const marked = (s: { text: string; ranges: Array<[number, number]> }) =>
  s.ranges.map(([a, b]) => s.text.slice(a, b))

describe('snippets', () => {
  it('picks the window with the most distinct terms', () => {
    const text =
      'Queues appear everywhere. ' +
      'filler words go here. '.repeat(20) +
      'A priority queue keeps the frontier ordered.'
    const s = makeSnippet(text, ['priority', 'queue'], 120)
    expect(s.text).toContain('A priority queue')
    expect(marked(s)).toEqual(['priority', 'queue'])
  })
  it('adds an ellipsis where the text was cut', () => {
    const text = 'word '.repeat(60) + 'target ' + 'word '.repeat(60)
    const s = makeSnippet(text, ['target'], 80)
    expect(s.text.startsWith('…')).toBe(true)
    expect(s.text.endsWith('…')).toBe(true)
    expect(marked(s)).toEqual(['target'])
  })
  it('keeps offsets on accented text', () => {
    expect(highlightRanges('Galápagos finches', ['galapago', 'finch'])).toEqual([
      [0, 9],
      [10, 17],
    ])
  })
  it('highlights the word a fuzzy term came from', () => {
    const s = makeSnippet('Each priority level has its own queue.', ['priority'])
    expect(marked(s)).toEqual(['priority'])
    expect(highlightRanges('Shortest paths', ['path'])).toEqual([[9, 14]])
  })
  it('returns nothing for empty text', () => {
    expect(makeSnippet('   ', ['a'])).toEqual({ text: '', ranges: [] })
  })
})
