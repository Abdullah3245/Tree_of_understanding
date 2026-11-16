import { DURATION, EASE, cubicBezier, enter, exit, listItem, prefersReducedMotion, tween } from '@/lib/motion'

describe('motion tokens', () => {
  it('builds transitions from the tokens', () => {
    expect(enter()).toEqual({ duration: DURATION.base, ease: EASE.out })
    expect(exit()).toEqual({ duration: DURATION.fast, ease: EASE.in })
    expect(listItem(20).transition.delay).toBeCloseTo(0.24)
    expect(listItem(0).transition.delay).toBe(0)
  })

  it('evaluates cubic-bezier curves', () => {
    const ease = cubicBezier(EASE.out)
    expect(ease(0)).toBe(0)
    expect(ease(1)).toBe(1)
    expect(ease(0.5)).toBeGreaterThan(0.8) // ease-out is mostly done halfway
    const linear = cubicBezier([0, 0, 1, 1])
    expect(linear(0.3)).toBeCloseTo(0.3, 3)
  })

  it('tweens on animation frames and can be cancelled', () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
    vi.stubGlobal('cancelAnimationFrame', () => {})
    const values: number[] = []
    tween(0, 100, 200, (v) => values.push(v))
    frames.shift()!(1000)
    frames.shift()!(1100)
    frames.shift()!(1200)
    expect(values[0]).toBe(0)
    expect(values.at(-1)).toBe(100)
    expect(frames).toHaveLength(0)
    const cancel = tween(0, 1, 200, (v) => values.push(v))
    cancel()
    vi.unstubAllGlobals()
  })

  it('jumps to the end under reduced motion', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    expect(prefersReducedMotion()).toBe(true)
    const values: number[] = []
    tween(0, 5, 300, (v) => values.push(v))
    expect(values).toEqual([5])
  })
})
