// src/features/hello/specimens.ts — what the R2 component matrix shows: 6 components × 4 states (D25), the labels of
// every concept-node state, and the sample file (the note from Jimmy's study session).
import type { ConceptNodeState } from '@/components/ui/concept-node'
import type { FileEntry } from '@/lib/model/types'

export const MATRIX_STATES = ['default', 'hover', 'selected', 'disabled'] as const
export type MatrixState = (typeof MATRIX_STATES)[number]
export const MATRIX_COMPONENTS = [
  { id: 'button-primary', label: 'Primary button' },
  { id: 'button-secondary', label: 'Secondary button' },
  { id: 'chip', label: 'Chip' },
  { id: 'toggle', label: 'Toggle' },
  { id: 'file-row', label: 'File row' },
  { id: 'concept-node', label: 'Concept node' },
] as const
export type ComponentId = (typeof MATRIX_COMPONENTS)[number]['id']

export const STATE_LABEL: Record<MatrixState, string> = {
  default: 'Default',
  hover: 'Hover',
  selected: 'Selected',
  disabled: 'Disabled',
}
export const NODE_STATE_LABEL: Record<ConceptNodeState, string> = {
  default: 'Default',
  hover: 'Hover',
  focus: 'Keyboard focus',
  selected: 'Selected',
  dimmed: 'Faded',
  target: 'Link target',
  linked: 'Already linked',
  drop: 'Drop target',
  dragging: 'Dragging',
  disabled: 'Read-only',
}

/** The sample file of the matrix: the note from Jimmy's study session. */
export const SAMPLE_FILE: FileEntry = {
  path: 'Algorithms/Notes/BFS_shortest_paths.pdf',
  name: 'BFS_shortest_paths.pdf',
  ext: 'pdf',
  kind: 'pdf',
  size: 1600,
  modified: Date.UTC(2026, 10, 10, 14, 20),
  links: [
    { conceptId: 'c_bfs', label: 'related to', createdAt: '2026-11-10T14:20:00.000Z' },
    { conceptId: 'c_shortest', label: 'example of', createdAt: '2026-11-10T14:21:00.000Z' },
  ],
  conceptIds: ['c_bfs', 'c_shortest'],
  mapIds: ['m_algorithms'],
  starred: false,
  private: false,
  note: false,
  missing: false,
  blurPreview: false,
  hasLock: false,
  locked: false,
}
