import * as copy from '@/lib/copy'
import { EMPTY, PROOF, TOAST, plural } from '@/lib/copy'

function allStrings(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (typeof value === 'function') {
    const out = (value as (...a: unknown[]) => unknown)('Sample', 3)
    return allStrings(out)
  }
  if (value && typeof value === 'object') return Object.values(value).flatMap(allStrings)
  return []
}

describe('copy', () => {
  it('formats plural counts and toasts like the prototype', () => {
    expect(plural(1, 'file')).toBe('1 file')
    expect(plural(3, 'concept')).toBe('3 concepts')
    expect(plural(2, 'query', 'queries')).toBe('2 queries')
    expect(TOAST.linked('Dijkstra', 3)).toBe('Linked to Dijkstra · one file, 3 concepts')
    expect(TOAST.filesAdded(3)).toBe('3 files added.')
    expect(TOAST.filesAdded(1)).toBe('1 file added.')
  })

  it('gives every empty state a body', () => {
    for (const entry of Object.values(EMPTY)) expect(entry.body.length).toBeGreaterThan(0)
  })

  it('keeps every ProofLine highlight inside its sentence', () => {
    expect(PROOF.noCopy.text).toContain(PROOF.noCopy.highlight)
    expect(PROOF.folders.text).toContain(PROOF.folders.highlight)
    const linked = PROOF.linkedCount(3)
    expect(linked.text).toBe('One file, now in 3 concepts. No copies created.')
    expect(linked.text).toContain(linked.highlight)
  })

  it('never says prototype, browser session or upload-for-linking', () => {
    const strings = allStrings(copy)
    expect(strings.length).toBeGreaterThan(40)
    for (const s of strings) {
      expect(s).not.toMatch(/prototype|browser session|demo privacy/i)
      expect(s).not.toMatch(/locked/i) // the lock title lives in features/privacy/copy.ts (D14)
    }
  })
})
