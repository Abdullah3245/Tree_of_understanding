// src/features/privacy/testing.ts — shared set-up for the privacy and Settings component tests (never imported by the app).
import { act } from '@testing-library/react'
import { DEFAULT_PREFERENCES, EMPTY_LOCAL, type Preferences } from '@/lib/model/types'
import { resetFileLockForTests } from '@/lib/privacy/fileLock'
import { resetLockForTests } from '@/lib/privacy/lock'
import { resetNetworkMonitorForTests } from '@/lib/privacy/network'
import { hashPasscode } from '@/lib/privacy/passcode'
import { useAppStore } from '@/lib/store'
import { T0, scanFiles, starter } from '@/test/fixtures'

/** The sample-like workspace of src/test/fixtures, fresh prefs, empty throttle, empty session and network log. */
export function resetPrivacyTest(prefs: Partial<Preferences> = {}): void {
  try {
    window.localStorage.clear()
    window.sessionStorage.clear()
  } catch {
    /* jsdom always has both */
  }
  resetLockForTests()
  resetFileLockForTests()
  resetNetworkMonitorForTests()
  window.history.replaceState(null, '', '#/')
  act(() => {
    useAppStore.getState().hydrate({
      source: { id: 'sample', kind: 'sample', name: 'Sample workspace' },
      index: starter(),
      scan: { files: scanFiles(), scannedAt: T0, durationMs: 3, truncated: false },
      local: EMPTY_LOCAL,
      prefs: { ...DEFAULT_PREFERENCES, ...prefs },
      connection: 'connected',
    })
    useAppStore.setState({ toasts: [], past: [], future: [], readOnly: false })
  })
}

/** Stores a passcode record hashed with 1,000 rounds (plan 50 §7.2) so tests stay fast. */
export async function givePasscode(code: string): Promise<void> {
  const passcode = await hashPasscode(code, { iterations: 1000 })
  act(() => useAppStore.getState().setPrefs({ passcode }))
}

export const prefs = () => useAppStore.getState().prefs
