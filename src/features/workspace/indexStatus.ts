// src/features/workspace/indexStatus.ts — the slice of the search area's SearchStatus that IndexProgress and WorkspaceGate
// read. Structural, so `useSearchStatus()` can be passed as is without this feature importing the search area.
export interface IndexStatusLike {
  phase: 'idle' | 'restoring' | 'indexing' | 'ready' | 'error'
  done: number
  total: number
  failed?: number
}

export function isIndexing(status: IndexStatusLike): boolean {
  return status.phase === 'indexing' || status.phase === 'restoring'
}
