import { describe, expect, it } from 'vitest'
import { fold, INDEX_VERSION, processTerm, singular, tokenize, topicTerms } from '@/lib/search/tokenize'

describe('tokenize', () => {
  it('folds case, diacritics and curly apostrophes', () => {
    expect(fold('Galápagos')).toBe('galapagos')
    expect(fold('Dijkstra’s')).toBe("dijkstra's")
  })
  it('splits words and keeps inner apostrophes', () => {
    expect(tokenize('Dijkstra’s O(V+E)')).toEqual(["dijkstra's", 'o', 'v', 'e'])
  })
  it('turns raw words into index terms', () => {
    expect(processTerm("dijkstra's")).toBe('dijkstra')
    expect(processTerm('o')).toBeNull()
    expect(processTerm('9')).toBe('9')
    expect(processTerm('x'.repeat(41))).toBeNull()
  })
  it('folds plurals only', () => {
    const table: Record<string, string> = {
      paths: 'path',
      queries: 'query',
      classes: 'class',
      boxes: 'box',
      status: 'status',
      analysis: 'analysis',
      bus: 'bus',
    }
    for (const [word, term] of Object.entries(table)) expect(singular(word)).toBe(term)
  })
  it('drops stop words and numbers for topic terms', () => {
    expect(topicTerms('The lecture on 3 shortest paths and the queue')).toEqual(['shortest', 'path', 'queue'])
  })
  it('is index version 1', () => {
    expect(INDEX_VERSION).toBe(1)
  })
})
