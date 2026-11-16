import { toWorkspaceFile } from '@/lib/model/paths'
import type { TouIndex, WorkspaceFile } from '@/lib/model/types'

export const T0 = Date.UTC(2026, 10, 9, 15, 0, 0)
export const wf = (path: string, size = 1000, modified = T0): WorkspaceFile =>
  toWorkspaceFile(path, size, modified)

export function starter(): TouIndex {
  return {
    format: 'tou',
    version: 1,
    workspaceName: 'School',
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
    maps: [
      {
        id: 'm_algorithms',
        name: 'Algorithms',
        description: 'Find the logic between the lines.',
        icon: 'Network',
      },
      { id: 'm_bio', name: 'Biology', description: '', icon: 'Leaf' },
    ],
    concepts: [
      { id: 'c_graph', mapId: 'm_algorithms', name: 'Graph Theory', description: '', x: 360, y: 100 },
      { id: 'c_bfs', mapId: 'm_algorithms', name: 'BFS', description: '', x: 190, y: 260 },
      { id: 'c_shortest', mapId: 'm_algorithms', name: 'Shortest Paths', description: '', x: 360, y: 455 },
      { id: 'c_dijkstra', mapId: 'm_algorithms', name: 'Dijkstra', description: '', x: 540, y: 650 },
      { id: 'c_cell', mapId: 'm_bio', name: 'Cell Biology', description: '', x: 0, y: 0 },
    ],
    edges: [
      { id: 'e_1', mapId: 'm_algorithms', from: 'c_graph', to: 'c_bfs', label: 'part of' },
      { id: 'e_2', mapId: 'm_algorithms', from: 'c_bfs', to: 'c_shortest', label: 'used for' },
      { id: 'e_3', mapId: 'm_algorithms', from: 'c_shortest', to: 'c_dijkstra', label: 'example of' },
    ],
    units: [],
    files: {
      'Algorithms/Notes/BFS_shortest_paths.pdf': {
        size: 10575,
        modified: T0,
        links: [
          { conceptId: 'c_bfs', label: 'related to', createdAt: '2026-11-09T15:00:00.000Z' },
          { conceptId: 'c_shortest', label: 'example of', createdAt: '2026-11-09T15:00:00.000Z' },
        ],
      },
      'Algorithms/Notes/Private diary.md': {
        size: 300,
        modified: T0 + 1,
        links: [{ conceptId: 'c_bfs', label: 'related to', createdAt: '2026-11-09T15:00:00.000Z' }],
        private: true,
        note: true,
      },
    },
  }
}
export const scanFiles = (): WorkspaceFile[] => [
  wf('Algorithms/Lectures/Lecture 9 - Dijkstra.pdf', 20000, T0 - 5000),
  wf('Algorithms/Notes/BFS_shortest_paths.pdf', 10575, T0),
  wf('Algorithms/Notes/Private diary.md', 300, T0 + 1),
  wf('Inbox/HW3_solutions.pdf', 4000, T0 - 9000),
]
