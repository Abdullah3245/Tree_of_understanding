// src/lib/store/hooks.ts — the React surface of the store. Components never read `state.index.files` or `state.scan.files`
// directly: files always come through the view, so Demo mode applies everywhere in the same render.
import { useEffect } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type {
  Concept,
  ConceptEdge,
  ConceptMap,
  FileEntry,
  FilePath,
  Hierarchy,
  Id,
  MapStats,
  Unit,
  WorkspaceView,
} from '@/lib/model/types'
import { useAppStore, type WorkspaceActivity } from '@/lib/store'
import { selectView } from '@/lib/store/view'

const NO_FILES: FileEntry[] = []
const NO_CONCEPTS: Concept[] = []
const NO_EDGES: ConceptEdge[] = []
const NO_UNITS: Unit[] = []
const ZERO_STATS: MapStats = { concepts: 0, edges: 0, files: 0, links: 0 }

export const useView = (): WorkspaceView => useAppStore(selectView)
/** Opening or re-listing a folder (WorkspaceGate, status bar); null when idle. */
export const useWorkspaceActivity = (): WorkspaceActivity | null => useAppStore((s) => s.activity)
/** Maps in display order: starred first. */
export const useMaps = (): ConceptMap[] => useAppStore(useShallow((s) => selectView(s).maps))
export const useFile = (path: FilePath | null | undefined): FileEntry | undefined =>
  useAppStore((s) => (path ? selectView(s).fileByPath.get(path) : undefined))
export const useConceptFiles = (conceptId: Id | null | undefined): FileEntry[] =>
  useAppStore(
    useShallow((s) => (conceptId ? (selectView(s).filesByConcept.get(conceptId) ?? NO_FILES) : NO_FILES)),
  )
export const useFileCount = (conceptId: Id): number =>
  useAppStore((s) => selectView(s).fileCountByConcept.get(conceptId) ?? 0)
export const useMapStats = (mapId: Id): MapStats =>
  useAppStore(useShallow((s) => selectView(s).statsByMap.get(mapId) ?? ZERO_STATS))
export const useMapConcepts = (mapId: Id): Concept[] =>
  useAppStore(useShallow((s) => selectView(s).conceptsByMap.get(mapId) ?? NO_CONCEPTS))
export const useMapEdges = (mapId: Id): ConceptEdge[] =>
  useAppStore(useShallow((s) => selectView(s).edgesByMap.get(mapId) ?? NO_EDGES))
export const useMapUnits = (mapId: Id): Unit[] =>
  useAppStore(useShallow((s) => selectView(s).unitsByMap.get(mapId) ?? NO_UNITS))
export const useHierarchy = (mapId: Id): Hierarchy | undefined =>
  useAppStore((s) => selectView(s).hierarchyByMap.get(mapId))
export const useUnlinkedFiles = (): FileEntry[] => useAppStore(useShallow((s) => selectView(s).unlinked))
/** Recently opened files that are still visible (private ones disappear in Demo mode), newest first. */
export const useRecentFiles = (limit = 30): FileEntry[] =>
  useAppStore(
    useShallow((s) => {
      const view = selectView(s)
      const out: FileEntry[] = []
      for (const r of s.local.recent) {
        const f = view.fileByPath.get(r.path)
        if (f && !f.missing) out.push(f)
        if (out.length === limit) break
      }
      return out
    }),
  )
export const useCanUndo = (): boolean => useAppStore((s) => s.past.length > 0 && !s.readOnly)
export const useCanRedo = (): boolean => useAppStore((s) => s.future.length > 0 && !s.readOnly)
/** Actions are stable for the lifetime of the store: read them without subscribing. */
export const actions = () => useAppStore.getState()

/** Mount once in the app shell. ⌘Z / Ctrl+Z = undo; ⇧⌘Z / Ctrl+Shift+Z / Ctrl+Y = redo. Text fields keep their native undo. */
export function useHistoryShortcuts(enabled = true): void {
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return
      const key = e.key.toLowerCase()
      const redo = (key === 'z' && e.shiftKey) || (key === 'y' && e.ctrlKey && !e.metaKey)
      if (key !== 'z' && !redo) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName))) return
      if (useAppStore.getState().prefs.locked) return
      e.preventDefault()
      if (redo) useAppStore.getState().redo()
      else useAppStore.getState().undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enabled])
}
