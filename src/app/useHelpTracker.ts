// src/app/useHelpTracker.ts — ticks off the help guide's five steps as the student does them (plan 60 §6.10):
// BFS selected once, a file opened, a link made, Undo used, Folders visited. Derived from the route and the store,
// so no feature has to report anything.
import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { shell } from '@/app/shellStore'
import { useAppStore } from '@/lib/store'

export function useHelpTracker(): void {
  const { search } = useLocation()

  useEffect(() => {
    const params = new URLSearchParams(search)
    const conceptId = params.get('concept')
    if (conceptId) {
      const concept = useAppStore.getState().index.concepts.find((c) => c.id === conceptId)
      if (concept && concept.name.trim().toLowerCase() === 'bfs') shell().markHelpStep('selectBfs')
    }
    if (params.get('file')) shell().markHelpStep('openFile')
    if (params.get('view') === 'folders') shell().markHelpStep('folders')
  }, [search])

  useEffect(
    () =>
      useAppStore.subscribe((s, prev) => {
        if (s.lastLinked && s.lastLinked !== prev.lastLinked) shell().markHelpStep('link')
        if (s.future.length > prev.future.length) shell().markHelpStep('undo')
        if (s.local.recent !== prev.local.recent && s.local.recent.length > 0) {
          const newest = s.local.recent[0]
          if (newest && newest !== prev.local.recent[0]) shell().markHelpStep('openFile')
        }
      }),
    [],
  )
}
