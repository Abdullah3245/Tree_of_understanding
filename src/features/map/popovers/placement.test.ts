import { sideFor } from './placement'

describe('sideFor', () => {
  it('opens below when it fits, above when that fits, beside the point otherwise', () => {
    expect(sideFor(100, 460, 800)).toBe('bottom')
    expect(sideFor(700, 460, 800)).toBe('top')
    // 1280 × 800, a pill in the middle: 470 px fits neither above nor below, so it goes beside and slides.
    expect(sideFor(400, 470, 800)).toBe('right')
    // 200 % zoom: nothing fits; beside, scrolling its body.
    expect(sideFor(200, 470, 400)).toBe('right')
  })
})
