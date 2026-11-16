// src/lib/store/prefsSlice.ts — local-only preferences (IndexedDB `kv`, never in the .tou file).
import { DEFAULT_PREFERENCES } from '@/lib/model/types'
import type { AppSlice, PrefsSlice } from '@/lib/store/types'

export const createPrefsSlice: AppSlice<PrefsSlice> = (set) => ({
  prefs: DEFAULT_PREFERENCES,
  setPrefs: (patch) => set((s) => ({ prefs: { ...s.prefs, ...patch } })),
  /** The single switch for Demo mode: `selectView` reads it, so every screen changes in the same render. */
  setDemoMode: (on) => set((s) => (s.prefs.demoMode === on ? s : { prefs: { ...s.prefs, demoMode: on } })),
})
