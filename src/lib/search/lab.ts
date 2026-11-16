// src/lib/search/lab.ts — the search members of the Lab's adapters (src/features/lab/adapters.ts), so integration can
// bind them in one line each. They go through exactly the code paths the search field and the inbox use.
import type { FilePath, Id } from '@/lib/model/types'
import { selectView } from '@/lib/store/view'
import { useAppStore } from '@/lib/store'
import { searchService } from '@/lib/search/instance'
import { runSearch } from '@/lib/search/run'
import { useSearchStore } from '@/lib/search/store'

/** True while the index is being restored or built, so a check should wait for it before measuring. */
const building = () => {
  const phase = useSearchStore.getState().phase
  return phase === 'restoring' || phase === 'indexing'
}

/** R9: every file that matches `query`, best first, Demo mode applied. Waits for the index when it is still building. */
export async function labSearch(query: string): Promise<FilePath[]> {
  if (building()) await searchService.whenReady()
  const view = selectView(useAppStore.getState())
  const results = runSearch(query, {
    view,
    engine: searchService.engine(),
    concepts: searchService.conceptIndex(),
  })
  return results.files.map((h) => h.entry.path)
}

export function labIndexStatus(): {
  state: 'idle' | 'indexing' | 'ready' | 'error'
  indexed: number
  total: number
} {
  const s = useSearchStore.getState()
  const files = useAppStore.getState().scan.files.length
  const state = s.phase === 'restoring' ? 'indexing' : s.phase
  return { state, indexed: s.phase === 'ready' ? s.docs : Math.min(s.docs, s.done), total: files }
}

export const labReindex = (): Promise<void> => searchService.reindex()

/** R10: the top suggested concept of a file, or null (waits until its text is read). */
export async function labSuggest(path: FilePath): Promise<Id | null> {
  let result = searchService.suggestFor(path)
  if (result === 'pending' && building()) {
    await searchService.whenReady()
    result = searchService.suggestFor(path)
  }
  return result && result !== 'pending' ? (result.top?.conceptId ?? null) : null
}
