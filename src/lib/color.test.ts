import { contrastRatio, formatRatio, parseHex, relativeLuminance, wcagGrade } from '@/lib/color'

describe('color', () => {
  it('computes WCAG contrast for the brand pairs', () => {
    const navyMint = contrastRatio('#243c4c', '#f4fcfb')
    expect(navyMint).toBeGreaterThanOrEqual(11.03)
    expect(navyMint).toBeLessThanOrEqual(11.05)
    const whiteBlue = contrastRatio('#ffffff', '#5289ad')
    expect(whiteBlue).toBeGreaterThanOrEqual(3.78)
    expect(whiteBlue).toBeLessThanOrEqual(3.8)
    expect(contrastRatio('#5289ad', '#ffffff')).toBe(whiteBlue)
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 5)
    expect(contrastRatio('#4c6778', '#f4fcfb')).toBeGreaterThanOrEqual(4.5) // mist-700 on mint: muted text is AA
  })

  it('grades ratios at the thresholds', () => {
    expect(wcagGrade(7.0)).toBe('AAA')
    expect(wcagGrade(4.5)).toBe('AA')
    expect(wcagGrade(3.0)).toBe('AA large')
    expect(wcagGrade(2.99)).toBe('Fail')
  })

  it('parses short and long hex and rejects junk', () => {
    expect(parseHex('#fff')).toEqual([255, 255, 255])
    expect(parseHex('243C4C')).toEqual([36, 60, 76])
    expect(() => parseHex('rgb(0 0 0)')).toThrow()
    expect(relativeLuminance('#000000')).toBe(0)
    expect(formatRatio(11.0412)).toBe('11.04:1')
  })
})
