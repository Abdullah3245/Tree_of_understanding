import { describe, expect, it } from 'vitest'
import { SUGGESTION_CASES } from '@/lib/sample/datasets/course'
import { buildStarterMaps } from '@/lib/sample/starter'
import {
  SUGGEST_MIN_MARGIN,
  SUGGEST_MIN_SCORE,
  SUGGEST_STRONG_MARGIN,
  SUGGEST_STRONG_SCORE,
  SuggestionModel,
  buildConceptProfiles,
} from '@/lib/search/suggest'
import { courseTexts } from '@/lib/search/testing'

const model = new SuggestionModel(buildConceptProfiles(buildStarterMaps()))
const UNRELATED: Record<string, string> = {
  recipe:
    'Preheat the oven to 180 degrees. Whisk two eggs with sugar until pale, fold in the flour and butter, then bake the sponge for twenty five minutes until golden. Let it cool before adding the cream and fresh strawberries on top.',
  rental:
    'The tenant agrees to pay the monthly rent on the first day of each month. The deposit is returned within thirty days after the keys are handed back, minus the cost of any damage beyond normal wear and tear to the flat.',
  football:
    'The home side pressed high from the first whistle and scored twice before half time. After the break the visitors brought on two strikers, but the goalkeeper made three fine saves to keep the clean sheet and the points.',
  timetable:
    'Monday 9:00 room B12, Tuesday 11:00 room C4, Wednesday free, Thursday 14:00 lab session in building D, Friday 10:00 seminar. The bus leaves the main gate every fifteen minutes during term time.',
  cover:
    'Dear hiring manager, I am writing to apply for the summer internship at your company. I enjoy working in teams, I am organised and reliable, and I would welcome the chance to learn from your staff.',
  physics:
    'A projectile launched at an angle follows a parabola when air resistance is ignored. The horizontal velocity stays constant while gravity accelerates the body downward at about nine point eight metres per second squared.',
  history:
    'The treaty ended a long war between the two kingdoms. Borders were redrawn, the river became the new frontier, and both crowns agreed to exchange prisoners and reopen the old trade routes along the coast.',
  filler:
    'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo.',
}

describe('concept suggestions (R10)', () => {
  it('suggests the right concept for at least 8 of the 10 lecture files, all strong today', async () => {
    const texts = await courseTexts()
    let good = 0
    for (const c of SUGGESTION_CASES) {
      const s = model.suggest(c.path.split('/').pop()!, texts.get(c.path)!)
      if (s.top?.conceptId === c.conceptId) good++
      expect(s.strength).toBe('strong')
    }
    expect(SUGGESTION_CASES).toHaveLength(10)
    expect(good).toBeGreaterThanOrEqual(8)
  })
  it('suggests nothing for unrelated text', () => {
    for (const [name, text] of Object.entries(UNRELATED)) {
      const s = model.suggest(`${name}.txt`, text)
      expect(s.top, name).toBeNull()
      expect(s.strength).toBe('none')
    }
  })
  it('needs words, not a bare file name (images never reach the model: service.suggestFor returns null)', () => {
    expect(model.suggest('IMG_2041.png', '').top).toBeNull()
    expect(model.suggest('scan.pdf', '').candidates).toEqual([])
  })
  it('respects the thresholds', async () => {
    const texts = await courseTexts()
    for (const c of SUGGESTION_CASES) {
      const s = model.suggest(c.path.split('/').pop()!, texts.get(c.path)!)
      const [a, b] = s.candidates
      if (!s.top) continue
      const margin = a!.score - (b?.score ?? 0)
      expect(a!.score).toBeGreaterThanOrEqual(SUGGEST_MIN_SCORE)
      expect(margin).toBeGreaterThanOrEqual(SUGGEST_MIN_MARGIN)
      if (s.strength === 'strong') {
        expect(a!.score).toBeGreaterThanOrEqual(SUGGEST_STRONG_SCORE)
        expect(margin).toBeGreaterThanOrEqual(SUGGEST_STRONG_MARGIN)
      }
      expect(s.candidates.length).toBeLessThanOrEqual(3)
    }
  })
  it('scores a 220,000-character text in under a second', async () => {
    const texts = await courseTexts()
    const big = [...texts.values()].join('\n').repeat(40).slice(0, 220_000)
    const t0 = performance.now()
    model.suggest('big.pdf', big)
    expect(performance.now() - t0).toBeLessThan(1000)
  })
})
