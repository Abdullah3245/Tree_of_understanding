// src/lib/search/store.ts — the search status: a tiny store of its own, so the app store's types stay untouched.
import { create } from 'zustand'

export type SearchPhase = 'idle' | 'restoring' | 'indexing' | 'ready' | 'error'
export interface SearchStatus {
  phase: SearchPhase
  total: number // extraction jobs of this run (done + waiting + reading)
  done: number
  failed: number
  docs: number // files in the index
  terms: number
  rev: number // +1 whenever results may have changed (at most every 250 ms while indexing)
  restored: boolean // the index came back from IndexedDB
  restoreMs: number | null
  firstIndexMs: number | null
  lastIndexMs: number | null
  error: string | null
}

export const INITIAL_SEARCH_STATUS: SearchStatus = {
  phase: 'idle',
  total: 0,
  done: 0,
  failed: 0,
  docs: 0,
  terms: 0,
  rev: 0,
  restored: false,
  restoreMs: null,
  firstIndexMs: null,
  lastIndexMs: null,
  error: null,
}

export const useSearchStore = create<SearchStatus>()(() => ({ ...INITIAL_SEARCH_STATUS }))
