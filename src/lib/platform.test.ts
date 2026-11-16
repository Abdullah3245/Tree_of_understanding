import { formatKeys, shortcutLabel } from '@/lib/platform'

describe('platform keys', () => {
  it('names mod as ⌘ on macOS and Ctrl elsewhere', () => {
    expect(formatKeys('mod+k', true)).toEqual(['⌘', 'K'])
    expect(formatKeys('mod+k', false)).toEqual(['Ctrl', 'K'])
    expect(formatKeys('shift+mod+z', true)).toEqual(['⇧', '⌘', 'Z'])
    expect(formatKeys('shift+mod+l', false)).toEqual(['Shift', 'Ctrl', 'L'])
    expect(formatKeys('esc', true)).toEqual(['Esc'])
    expect(formatKeys('mod+,', false)).toEqual(['Ctrl', ','])
    expect(shortcutLabel('mod+k', true)).toBe('⌘K')
    expect(shortcutLabel('mod+k', false)).toBe('Ctrl+K')
  })
})
