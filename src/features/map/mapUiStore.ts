// src/features/map/mapUiStore.ts — map-local UI state (plan 30 §3): modes, editors and popovers. Not persisted.
// Touched only at gesture start / end, never per frame. Link mode, drop targets and the pending link live in the app
// store's SelectionSlice (plan 20); the selected concept lives in the URL.
import { create } from 'zustand'
import type { Point } from '@/lib/graph/geometry'
import type { BubbleScale } from '@/lib/graph/viewport'
import type { Id } from '@/lib/model/types'

export type NameEditor =
  { kind: 'create'; x: number; y: number; connectFrom: Id | null; unitId?: Id } | { kind: 'rename'; id: Id }

export interface MapUiState {
  connecting: { fromId: Id | null } | null // connect mode; fromId null = pick the first concept
  editor: NameEditor | null // map units
  edgeEditor: { edgeId: Id; anchor: Point /* client px */ } | null
  connectDraft: { from: Id; to: Id; anchor: Point /* client px */ } | null
  bubbleScale: BubbleScale
  /** D7 "Toggle focus mode": off = nothing fades, whatever is selected. */
  focusEnabled: boolean
  /** Polite live-region message; `seq` makes a repeated sentence announce again. */
  announcement: { text: string; seq: number }
  startConnecting(fromId?: Id | null): void
  cancelConnecting(): void
  openEditor(e: NameEditor): void
  closeEditor(): void
  openEdgeEditorAt(edgeId: Id, anchor: Point): void
  proposeEdge(from: Id, to: Id, anchor: Point): void
  closePopovers(): void
  setBubbleScale(s: BubbleScale): void
  setFocusEnabled(on: boolean): void
  announce(text: string): void
  reset(): void
}

const initial = {
  connecting: null,
  editor: null,
  edgeEditor: null,
  connectDraft: null,
  bubbleScale: 1 as BubbleScale,
  focusEnabled: true,
  announcement: { text: '', seq: 0 },
}

export const useMapUi = create<MapUiState>()((set) => ({
  ...initial,
  startConnecting: (fromId = null) =>
    set({ connecting: { fromId }, edgeEditor: null, connectDraft: null, editor: null }),
  cancelConnecting: () => set((s) => (s.connecting ? { connecting: null } : s)),
  openEditor: (editor) => set({ editor, edgeEditor: null, connectDraft: null }),
  closeEditor: () => set((s) => (s.editor ? { editor: null } : s)),
  openEdgeEditorAt: (edgeId, anchor) => set({ edgeEditor: { edgeId, anchor }, connectDraft: null }),
  proposeEdge: (from, to, anchor) =>
    set({ connectDraft: { from, to, anchor }, connecting: null, edgeEditor: null }),
  closePopovers: () =>
    set((s) => (s.edgeEditor || s.connectDraft ? { edgeEditor: null, connectDraft: null } : s)),
  setBubbleScale: (bubbleScale) => set((s) => (s.bubbleScale === bubbleScale ? s : { bubbleScale })),
  setFocusEnabled: (focusEnabled) => set({ focusEnabled }),
  announce: (text) => set((s) => ({ announcement: { text, seq: s.announcement.seq + 1 } })),
  reset: () => set((s) => ({ ...initial, focusEnabled: s.focusEnabled, announcement: s.announcement })),
}))

/**
 * The map that is on screen registers a handle so the module-level functions below (called from panels, the palette
 * and the linking choreography) can reach its registry and viewport without React context.
 */
export interface ActiveMapHandle {
  mapId: Id
  /**
   * Client centre of an edge's label pill. 'pending' when the edge is on this map but has no pill yet (it was inside a
   * collapsed unit, which this call expands, or its boxes overlap); null when the edge is not on this map.
   */
  edgeAnchor(edgeId: Id): Point | 'pending' | null
  nodeElement(conceptId: Id): Element | null
}
let active: ActiveMapHandle | null = null
export function setActiveMap(handle: ActiveMapHandle | null, onlyIf?: ActiveMapHandle): void {
  if (handle === null && onlyIf && active !== onlyIf) return
  active = handle
}

/** Plan 30 §3: enter connect mode; `fromId` skips the first pick (the concept panel's "Connect {name}"). */
export const startConnecting = (fromId?: Id | null): void =>
  useMapUi.getState().startConnecting(fromId ?? null)

const nextFrame = (cb: () => void) =>
  typeof requestAnimationFrame === 'function' ? requestAnimationFrame(cb) : setTimeout(cb, 16)

/** Opens the relationship editor of an edge, anchored at its label pill (plan 30 §7). No-op for an edge on another map. */
export function openEdgeEditor(edgeId: Id): void {
  const anchor = active?.edgeAnchor(edgeId) ?? null
  if (anchor === null) return
  if (anchor !== 'pending') {
    useMapUi.getState().openEdgeEditorAt(edgeId, anchor)
    return
  }
  // The unit holding the edge was just expanded: open once the next frame has laid the pill out.
  nextFrame(() => {
    const later = active?.edgeAnchor(edgeId) ?? null
    if (later === null) return
    useMapUi
      .getState()
      .openEdgeEditorAt(
        edgeId,
        later === 'pending' ? { x: window.innerWidth / 2, y: window.innerHeight / 3 } : later,
      )
  })
}

/** PLAN D8: client rect of a concept node on the visible map (LinkThread draws to it), or null. */
export function getNodeClientRect(id: Id): DOMRect | null {
  const el =
    active?.nodeElement(id) ??
    (typeof document !== 'undefined'
      ? document.querySelector(`[data-concept-id="${typeof CSS !== 'undefined' ? CSS.escape(id) : id}"]`)
      : null)
  if (!el) return null
  const box = el.querySelector('rect.node-body') ?? el
  return box.getBoundingClientRect()
}
