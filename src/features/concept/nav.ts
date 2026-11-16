// src/features/concept/nav.ts — the side panels' navigation. The selected concept and the open file live in the URL
// (`/map/:mapId?concept=&file=`, plan 20 §3); these helpers change it the same way the map does (replace, no history
// entry per click), expand a collapsed unit when one of its concepts is selected, and cross to another map when needed.
import { useCallback, useMemo } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import type { FilePath, Id } from '@/lib/model/types'
import { selectView, useAppStore } from '@/lib/store'

/** The file whose panel was just closed with Back: the concept panel puts focus back on its row. */
let closedFile: FilePath | null = null
/** Reads (and forgets) the file the user just came back from. */
export function takeClosedFile(): FilePath | null {
  const path = closedFile
  closedFile = null
  return path
}

export interface PanelNav {
  /** The `concept` and `file` URL parameters (raw; may name something that no longer exists). */
  conceptParam: string | null
  fileParam: string | null
  selectConcept(id: Id | null): void
  openFile(path: FilePath): void
  closeFile(): void
}

export function usePanelNav(): PanelNav {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const selectConcept = useCallback(
    (id: Id | null) => {
      if (!id) {
        setParams(
          (p) => {
            p.delete('concept')
            p.delete('file')
            return p
          },
          { replace: true },
        )
        return
      }
      const state = useAppStore.getState()
      const view = selectView(state)
      const concept = view.conceptById.get(id)
      if (!concept) return
      const unit = concept.unitId ? view.unitById.get(concept.unitId) : undefined
      if (unit?.collapsed) state.setUnitCollapsed(unit.id, false)
      if (pathname !== `/map/${concept.mapId}` || params.get('view') === 'folders') {
        navigate(`/map/${concept.mapId}?concept=${encodeURIComponent(id)}`)
        return
      }
      setParams(
        (p) => {
          p.set('concept', id)
          p.delete('file')
          return p
        },
        { replace: true },
      )
    },
    [navigate, params, pathname, setParams],
  )

  const openFile = useCallback(
    (path: FilePath) =>
      setParams(
        (p) => {
          p.set('file', path)
          return p
        },
        { replace: true },
      ),
    [setParams],
  )

  const closeFile = useCallback(
    () =>
      setParams(
        (p) => {
          closedFile = p.get('file')
          p.delete('file')
          return p
        },
        { replace: true },
      ),
    [setParams],
  )

  const conceptParam = params.get('concept')
  const fileParam = params.get('file')
  return useMemo(
    () => ({ conceptParam, fileParam, selectConcept, openFile, closeFile }),
    [conceptParam, fileParam, selectConcept, openFile, closeFile],
  )
}
