// src/features/map/measure.test.ts — text measuring: the jsdom fallback width, the per-font cache, D8's title font.
import { describe, expect, it } from 'vitest'
import { NODE_TITLE_FONT } from '@/components/ui/concept-node'
import { createTextMeasurer, measure } from '@/features/map/measure'

describe('createTextMeasurer', () => {
  it('falls back to length × size × 0.56 without a canvas (jsdom)', () => {
    const m = createTextMeasurer('700 15px Cantarell')
    expect(m('BFS')).toBeCloseTo(3 * 15 * 0.56)
    expect(createTextMeasurer('400 12px Cantarell')('part of')).toBeCloseTo(7 * 12 * 0.56)
  })

  it('caches per text and forgets on clear()', () => {
    const m = createTextMeasurer('700 15px Cantarell')
    const first = m('Graph Theory')
    expect(m('Graph Theory')).toBe(first)
    m.clear()
    expect(m('Graph Theory')).toBe(first)
  })

  it('measures node titles in the D8 title font', () => {
    expect(NODE_TITLE_FONT).toMatch(/15px/)
    expect(measure.title('Dijkstra')).toBeCloseTo(createTextMeasurer(NODE_TITLE_FONT)('Dijkstra'))
    expect(measure.title('Dijkstra')).toBeGreaterThan(measure.label('Dijkstra'))
  })
})
