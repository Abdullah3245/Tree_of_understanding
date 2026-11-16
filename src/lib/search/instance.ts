// src/lib/search/instance.ts — the app's one search service, wired to the real store, IndexedDB, folder and workers.
import { workspace } from '@/lib/persist'
import { cache } from '@/lib/persist/db'
import { useAppStore } from '@/lib/store'
import { EXTRACT_POOL_SIZE, createExtractorPool } from '@/lib/search/extractClient'
import { createSearchService } from '@/lib/search/service'

export const searchService = createSearchService({
  store: useAppStore,
  cache,
  readFile: (path) => workspace.provider().getFile(path),
  extractor: () => createExtractorPool(EXTRACT_POOL_SIZE),
  poolSize: EXTRACT_POOL_SIZE,
})

/** Called once by main.tsx after the first render (D6). Idempotent; the work starts one task later. */
export function startSearch(): void {
  searchService.start()
}
