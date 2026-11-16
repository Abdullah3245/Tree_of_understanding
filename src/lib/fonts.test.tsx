import { act, renderHook } from '@testing-library/react'
import { checkFonts, fontsReady, useFontStatus } from '@/lib/fonts'

function fakeFontSet(faces: Array<{ family: string; weight: string; status: string }>) {
  const listeners = new Set<() => void>()
  const set = {
    ready: Promise.resolve(),
    check: () => true,
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
    [Symbol.iterator]: () => faces[Symbol.iterator](),
    fire: () => listeners.forEach((l) => l()),
  }
  Object.defineProperty(document, 'fonts', { value: set, configurable: true })
  return set
}

afterEach(() => {
  // jsdom has no document.fonts; remove the fake again
  delete (document as unknown as { fonts?: unknown }).fonts
})

describe('fonts', () => {
  it('reports each Google Fonts face only when a matching face is loaded', () => {
    fakeFontSet([
      { family: 'Cantarell', weight: '400', status: 'loaded' },
      { family: 'Cantarell', weight: '700', status: 'unloaded' },
      { family: '"Fjalla One"', weight: '400', status: 'loaded' },
    ])
    expect(checkFonts(true)).toEqual({ cantarell400: true, cantarell700: false, fjalla: true, ready: true })
  })

  it('works without the Font Loading API', async () => {
    expect(checkFonts(false)).toEqual({
      cantarell400: false,
      cantarell700: false,
      fjalla: false,
      ready: false,
    })
    await expect(fontsReady()).resolves.toBeUndefined()
  })

  it('useFontStatus updates after document.fonts.ready and on loadingdone', async () => {
    const faces = [{ family: 'Cantarell', weight: '400', status: 'loaded' }]
    const set = fakeFontSet(faces)
    const { result } = renderHook(() => useFontStatus())
    await act(async () => {
      await set.ready
    })
    expect(result.current).toMatchObject({ cantarell400: true, fjalla: false, ready: true })
    faces.push({ family: 'Fjalla One', weight: '400', status: 'loaded' })
    act(() => set.fire())
    expect(result.current.fjalla).toBe(true)
  })
})
