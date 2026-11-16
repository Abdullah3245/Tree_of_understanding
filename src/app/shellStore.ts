// src/app/shellStore.ts — state that belongs to the app shell, not to the workspace document (plan 60 §5, PLAN D2/D13).
// Not persisted. Other areas read it too: the command palette (W4) reads `paletteOpen`, LibrarySearchBar reads
// `filtersOpen`, Settings › Data opens `{ kind: 'reset' }`, and the workspace area's OpenFolderDialog closes itself
// through `closeDialog()`.
import { create } from 'zustand'
import type { Id } from '@/lib/model/types'

/** The dialogs the shell hosts (PLAN D13: there is no settings dialog; Settings is the /settings route). */
export type ShellDialog =
  | { kind: 'help' }
  | { kind: 'newMap' }
  | { kind: 'addFiles'; conceptId?: Id }
  | { kind: 'openFolder' }
  | { kind: 'reset' }
export type ShellDialogKind = ShellDialog['kind']

/** 'auto' = full sidebar at ≥ 1200 px, 64 px rail below; 'open' = full (an overlay below 1200 px); 'closed' = rail. */
export type RailMode = 'auto' | 'open' | 'closed'

/** The five steps of Jimmy's study session shown in the help guide (plan 60 §6.10), in order. */
export const HELP_STEPS = ['selectBfs', 'openFile', 'link', 'undo', 'folders'] as const
export type HelpStep = (typeof HELP_STEPS)[number]
export type HelpProgress = Record<HelpStep, boolean>
const NO_PROGRESS: HelpProgress = {
  selectBfs: false,
  openFile: false,
  link: false,
  undo: false,
  folders: false,
}

export interface ShellState {
  paletteOpen: boolean
  setPaletteOpen(open: boolean): void
  dialog: ShellDialog | null
  openDialog(dialog: ShellDialog): void
  closeDialog(): void
  rail: RailMode
  setRail(rail: RailMode): void
  /** The topbar "Open search filters" button (PLAN D15) sets this; LibrarySearchBar opens its FilterPopover from it. */
  filtersOpen: boolean
  setFiltersOpen(open: boolean): void
  helpProgress: HelpProgress
  markHelpStep(step: HelpStep): void
  resetHelpProgress(): void
}

export const useShellStore = create<ShellState>()((set) => ({
  paletteOpen: false,
  setPaletteOpen: (paletteOpen) => set((s) => (s.paletteOpen === paletteOpen ? s : { paletteOpen })),
  dialog: null,
  // One shell dialog at a time; opening one closes the palette so focus never lands behind a modal.
  openDialog: (dialog) => set({ dialog, paletteOpen: false }),
  closeDialog: () => set((s) => (s.dialog === null ? s : { dialog: null })),
  rail: 'auto',
  setRail: (rail) => set((s) => (s.rail === rail ? s : { rail })),
  filtersOpen: false,
  setFiltersOpen: (filtersOpen) => set((s) => (s.filtersOpen === filtersOpen ? s : { filtersOpen })),
  helpProgress: NO_PROGRESS,
  markHelpStep: (step) =>
    set((s) => (s.helpProgress[step] ? s : { helpProgress: { ...s.helpProgress, [step]: true } })),
  resetHelpProgress: () => set({ helpProgress: NO_PROGRESS }),
}))

/** Read and call shell actions without subscribing (event handlers, effects). */
export const shell = () => useShellStore.getState()
