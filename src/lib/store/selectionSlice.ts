// src/lib/store/selectionSlice.ts — transient linking state shared by the map, the side panel and the Folders view.
// The selected concept, the open file and the view (map | folders) live in the URL, not here.
import type { AppSlice, SelectionSlice } from '@/lib/store/types'

export const createSelectionSlice: AppSlice<SelectionSlice> = (set) => ({
  linking: null,
  pendingLink: null,
  dropTarget: null,
  lastLinked: null,
  startLinking: (paths) => set({ linking: { paths }, pendingLink: null }),
  cancelLinking: () => set({ linking: null, pendingLink: null, dropTarget: null }),
  proposeLink: (files, conceptId, anchor = null) =>
    set({ pendingLink: { files, conceptId, anchor }, dropTarget: null }),
  setDropTarget: (dropTarget) =>
    set((s) =>
      s.dropTarget?.id === dropTarget?.id && s.dropTarget?.kind === dropTarget?.kind ? s : { dropTarget },
    ),
  markLinked: (paths, conceptId) =>
    set({ linking: null, pendingLink: null, lastLinked: { paths, conceptId, at: Date.now() } }),
})
