/// <reference types="node" />
// The token file is read from disk: Vitest runs with `css: false`, so a `?raw` CSS import would be empty.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BLUE_RAMP, BRAND_COLOURS, MIST_RAMP, TEXT_PAIRS } from '@/features/hello/palette'
import { contrastRatio } from '@/lib/color'

const tokens = readFileSync(`${process.cwd()}/src/styles/index.css`, 'utf8') // Vitest runs from the project root

/** Value of `--name: #hex` in the token file, lower case. */
function tokenHex(name: string): string | undefined {
  const match = new RegExp(`${name.replace(/[-]/g, '\\-')}:\\s*(#[0-9a-fA-F]{3,6})\\b`).exec(tokens)
  return match?.[1]?.toLowerCase()
}

describe('Hello styles palette', () => {
  it('lists the five brand colours of the brief, in order, equal to the tokens', () => {
    expect(BRAND_COLOURS.map((c) => c.hex)).toEqual(['#5289AD', '#ACBCBF', '#243C4C', '#F4FCFB', '#698696'])
    for (const colour of BRAND_COLOURS) expect(tokenHex(colour.token)).toBe(colour.hex.toLowerCase())
  })

  it('has ramps of 11 mist and 10 blue steps that equal the tokens', () => {
    expect(MIST_RAMP).toHaveLength(11)
    expect(BLUE_RAMP).toHaveLength(10)
    for (const step of [...MIST_RAMP, ...BLUE_RAMP]) expect(tokenHex(step.token)).toBe(step.hex)
  })

  it('keeps every listed text pair at AA (4.5:1) or better', () => {
    for (const pair of TEXT_PAIRS)
      expect(contrastRatio(pair.textHex, pair.bgHex), `${pair.text} on ${pair.bg}`).toBeGreaterThanOrEqual(
        4.5,
      )
  })
})
