// src/app/testing.tsx — shared helpers for the shell's component tests (not imported by the app).
import { act } from '@testing-library/react'
import { vi } from 'vitest'
import { useShellStore } from '@/app/shellStore'
import { DEFAULT_PREFERENCES, EMPTY_LOCAL } from '@/lib/model/types'
import { useAppStore } from '@/lib/store'
import { T0, scanFiles, starter } from '@/test/fixtures'

export const store = () => useAppStore.getState()

/** The sample fixtures: maps Algorithms and Biology, the BFS note set, nothing locked. */
export function hydrateStarter() {
  act(() =>
    store().hydrate({
      source: { id: 'sample', kind: 'sample', name: 'Sample workspace' },
      index: starter(),
      scan: { files: scanFiles(), scannedAt: T0, durationMs: 3, truncated: false },
      local: EMPTY_LOCAL,
      prefs: DEFAULT_PREFERENCES,
      connection: 'connected',
    }),
  )
  act(() => useShellStore.setState({ paletteOpen: false, dialog: null, rail: 'auto', filtersOpen: false }))
}

/** jsdom has no layout: answer the `desk` breakpoint (min-width: 75rem) as wide or narrow. */
export function setViewport(wide: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: query.includes('min-width: 75rem') ? wide : false,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

export function press(target: EventTarget, init: KeyboardEventInit) {
  let event!: KeyboardEvent
  act(() => {
    event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
    target.dispatchEvent(event)
  })
  return event
}
