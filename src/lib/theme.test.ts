import { afterEach, describe, expect, it, vi } from 'vitest'
import { sanitizePreferences } from '@/lib/model/prefs'
import { applyTheme, holdLightTheme, readStoredTheme, resolveTheme } from '@/lib/theme'

function mockSystem(dark: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: dark && query.includes('dark'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  applyTheme('light')
  localStorage.clear()
})

describe('theme', () => {
  it('resolves "system" from the OS setting and keeps explicit choices', () => {
    mockSystem(true)
    expect(resolveTheme('system')).toBe('dark')
    expect(resolveTheme('light')).toBe('light')
    mockSystem(false)
    expect(resolveTheme('system')).toBe('light')
    expect(resolveTheme('dark')).toBe('dark')
  })

  it('puts the dark class and color-scheme on <html> and remembers the choice for the next boot', () => {
    applyTheme('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(document.documentElement.style.colorScheme).toBe('dark')
    expect(readStoredTheme()).toBe('dark')
    expect(document.documentElement.classList.contains('theme-switching')).toBe(false) // only for the flip itself
    applyTheme('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(readStoredTheme()).toBe('light')
  })

  it('ignores an unknown stored value', () => {
    localStorage.setItem('tou-theme', 'sepia')
    expect(readStoredTheme()).toBeNull()
  })

  it('holds light mode for the brand pages and restores the saved choice on release', () => {
    applyTheme('dark')
    const release = holdLightTheme()
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    applyTheme('dark') // a change while held is saved but not shown
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    release()
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    release() // a second release is a no-op
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('stored preferences: theme defaults to "system" and an invalid value falls back', () => {
    expect(sanitizePreferences(undefined).theme).toBe('system')
    expect(sanitizePreferences({ theme: 'dark' }).theme).toBe('dark')
    expect(sanitizePreferences({ theme: 'neon' }).theme).toBe('system')
    expect(sanitizePreferences({ theme: 1 }).theme).toBe('system')
  })
})
