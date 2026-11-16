// src/lib/sample/starter.ts — the three starter maps (Algorithms, Biology, HCI): pre-loaded concepts, labelled edges and units.
// Ported from the Figma prototype's data.js with the corrections listed in plan 10 §11.7 (real hierarchy, readable labels).
//
// Edge convention (the whole app relies on it): the arrow runs from the broader / earlier idea (`from`, the hierarchy parent)
// to the idea the label describes (`to`): { from: c_shortest, to: c_dijkstra, label: 'example of' } reads
// "Dijkstra — example of — Shortest Paths".
import type { Concept, ConceptEdge, ConceptMap, Id, TouIndex, Unit } from '@/lib/model/types'

export const M_ALGORITHMS = 'm_algorithms'
export const M_BIOLOGY = 'm_biology'
export const M_HCI = 'm_hci'

const MAPS: ConceptMap[] = [
  { id: M_ALGORITHMS, name: 'Algorithms', description: 'Find the logic between the lines.', icon: 'Network' },
  { id: M_BIOLOGY, name: 'Biology', description: 'Life, connected at every level.', icon: 'Leaf' },
  { id: M_HCI, name: 'HCI', description: 'Understanding people and design.', icon: 'ScanEye' },
]

const UNITS: Array<[id: Id, mapId: Id, name: string]> = [
  ['u_alg_graphs', M_ALGORITHMS, 'Graph basics'],
  ['u_alg_paths', M_ALGORITHMS, 'Shortest paths'],
  ['u_alg_methods', M_ALGORITHMS, 'Methods'],
  ['u_bio_cells', M_BIOLOGY, 'Cells'],
  ['u_bio_genetics', M_BIOLOGY, 'Genetics'],
  ['u_bio_ecology', M_BIOLOGY, 'Ecology'],
  ['u_hci_design', M_HCI, 'Design'],
  ['u_hci_evaluation', M_HCI, 'Evaluation'],
]

// [id, mapId, name, description, x, y, unitId] — x/y = node centre in map units.
// Algorithms keeps the prototype's top-down arrangement; Biology and HCI are tidy left-to-right trees (row pitch 92 / 110).
const CONCEPTS: Array<[Id, Id, string, string, number, number, Id?]> = [
  [
    'c_graph',
    M_ALGORITHMS,
    'Graph Theory',
    'The language of nodes, edges, and connections.',
    360,
    100,
    'u_alg_graphs',
  ],
  [
    'c_bfs',
    M_ALGORITHMS,
    'BFS',
    'Breadth-first search · explore one level at a time.',
    190,
    260,
    'u_alg_graphs',
  ],
  [
    'c_dfs',
    M_ALGORITHMS,
    'DFS',
    'Depth-first search · follow each path to its end.',
    540,
    260,
    'u_alg_graphs',
  ],
  [
    'c_sorting',
    M_ALGORITHMS,
    'Sorting',
    'Putting information in a meaningful order.',
    85,
    420,
    'u_alg_methods',
  ],
  [
    'c_shortest',
    M_ALGORITHMS,
    'Shortest Paths',
    'Finding the most efficient route between nodes.',
    360,
    455,
    'u_alg_paths',
  ],
  ['c_greedy', M_ALGORITHMS, 'Greedy', 'Choose the best option at each step.', 635, 450, 'u_alg_methods'],
  [
    'c_bellman',
    M_ALGORITHMS,
    'Bellman–Ford',
    'Shortest paths, even with negative edge weights.',
    190,
    650,
    'u_alg_paths',
  ],
  [
    'c_dijkstra',
    M_ALGORITHMS,
    'Dijkstra',
    'Shortest paths with non-negative edge weights.',
    540,
    650,
    'u_alg_paths',
  ],

  ['c_bio_0', M_BIOLOGY, 'Biology', 'The study of living things, from molecules to ecosystems.', 90, 453],
  [
    'c_bio_1',
    M_BIOLOGY,
    'Cell Biology',
    'How cells are built, powered, and organised.',
    380,
    192,
    'u_bio_cells',
  ],
  [
    'c_bio_2',
    M_BIOLOGY,
    'Genetics',
    'How traits are stored, copied, and inherited through genes.',
    380,
    468,
    'u_bio_genetics',
  ],
  [
    'c_bio_3',
    M_BIOLOGY,
    'Ecology',
    'How organisms interact with each other and their environment.',
    380,
    698,
    'u_bio_ecology',
  ],
  [
    'c_bio_4',
    M_BIOLOGY,
    'Cellular respiration',
    'Cells break down glucose to release energy as ATP.',
    700,
    100,
    'u_bio_cells',
  ],
  [
    'c_bio_5',
    M_BIOLOGY,
    'Photosynthesis',
    'Plants turn sunlight, water, and carbon dioxide into sugar and oxygen.',
    700,
    192,
    'u_bio_cells',
  ],
  [
    'c_bio_6',
    M_BIOLOGY,
    'DNA',
    'The double helix that stores genetic instructions in base pairs.',
    700,
    376,
    'u_bio_genetics',
  ],
  [
    'c_bio_7',
    M_BIOLOGY,
    'RNA',
    'Messenger molecules that carry genetic code from DNA to ribosomes.',
    700,
    468,
    'u_bio_genetics',
  ],
  [
    'c_bio_8',
    M_BIOLOGY,
    'Evolution',
    'Populations change over generations through natural selection.',
    700,
    652,
    'u_bio_ecology',
  ],
  [
    'c_bio_9',
    M_BIOLOGY,
    'Proteins',
    'Chains of amino acids that fold into the cell’s working machinery.',
    700,
    560,
    'u_bio_genetics',
  ],
  [
    'c_bio_10',
    M_BIOLOGY,
    'Organelles',
    'Specialised compartments such as the nucleus and mitochondria.',
    700,
    284,
    'u_bio_cells',
  ],
  [
    'c_bio_11',
    M_BIOLOGY,
    'Ecosystems',
    'Communities of species and the energy and nutrients that flow between them.',
    700,
    744,
    'u_bio_ecology',
  ],

  [
    'c_hci_0',
    M_HCI,
    'Human–Computer Interaction',
    'How people understand, use, and experience interactive technology.',
    130,
    317,
  ],
  [
    'c_hci_1',
    M_HCI,
    'Research',
    'Interviews, observation, and surveys that reveal what users need.',
    440,
    140,
  ],
  [
    'c_hci_2',
    M_HCI,
    'Prototyping',
    'Quick sketches, wireframes, and mock-ups for trying ideas early.',
    730,
    250,
    'u_hci_design',
  ],
  [
    'c_hci_3',
    M_HCI,
    'Usability Testing',
    'Watching real participants attempt tasks to find where a design fails.',
    730,
    500,
    'u_hci_evaluation',
  ],
  [
    'c_hci_4',
    M_HCI,
    'Interaction Design',
    'Shaping how an interface behaves, responds, and gives feedback.',
    440,
    310,
    'u_hci_design',
  ],
  [
    'c_hci_5',
    M_HCI,
    'Accessibility',
    'Designing for people with disabilities: contrast, keyboard access, and screen readers.',
    730,
    370,
    'u_hci_design',
  ],
  [
    'c_hci_6',
    M_HCI,
    'Evaluation',
    'Judging a design against heuristics, metrics, and user goals.',
    440,
    500,
    'u_hci_evaluation',
  ],
]

// [id, mapId, from (parent), to, label]. Array order matters: a concept's hierarchy parent is the `from` of its FIRST incoming edge,
// so e_alg_5 (Shortest Paths → Dijkstra) must stay before e_alg_6 (Greedy → Dijkstra).
const EDGES: Array<[Id, Id, Id, Id, string]> = [
  ['e_alg_1', M_ALGORITHMS, 'c_graph', 'c_bfs', 'part of'],
  ['e_alg_2', M_ALGORITHMS, 'c_graph', 'c_dfs', 'part of'],
  ['e_alg_3', M_ALGORITHMS, 'c_bfs', 'c_shortest', 'requires'],
  ['e_alg_4', M_ALGORITHMS, 'c_shortest', 'c_bellman', 'example of'],
  ['e_alg_5', M_ALGORITHMS, 'c_shortest', 'c_dijkstra', 'example of'],
  ['e_alg_6', M_ALGORITHMS, 'c_greedy', 'c_dijkstra', 'example of'],

  ['e_bio_1', M_BIOLOGY, 'c_bio_0', 'c_bio_1', 'part of'],
  ['e_bio_2', M_BIOLOGY, 'c_bio_0', 'c_bio_2', 'part of'],
  ['e_bio_3', M_BIOLOGY, 'c_bio_0', 'c_bio_3', 'part of'],
  ['e_bio_4', M_BIOLOGY, 'c_bio_1', 'c_bio_4', 'part of'],
  ['e_bio_5', M_BIOLOGY, 'c_bio_1', 'c_bio_5', 'part of'],
  ['e_bio_6', M_BIOLOGY, 'c_bio_1', 'c_bio_10', 'part of'],
  ['e_bio_7', M_BIOLOGY, 'c_bio_2', 'c_bio_6', 'part of'],
  ['e_bio_8', M_BIOLOGY, 'c_bio_2', 'c_bio_7', 'part of'],
  ['e_bio_9', M_BIOLOGY, 'c_bio_2', 'c_bio_9', 'part of'],
  ['e_bio_10', M_BIOLOGY, 'c_bio_3', 'c_bio_8', 'related to'],
  ['e_bio_11', M_BIOLOGY, 'c_bio_3', 'c_bio_11', 'part of'],

  ['e_hci_1', M_HCI, 'c_hci_0', 'c_hci_1', 'part of'],
  ['e_hci_2', M_HCI, 'c_hci_0', 'c_hci_4', 'part of'],
  ['e_hci_3', M_HCI, 'c_hci_0', 'c_hci_6', 'part of'],
  ['e_hci_4', M_HCI, 'c_hci_4', 'c_hci_2', 'used for'],
  ['e_hci_5', M_HCI, 'c_hci_4', 'c_hci_5', 'part of'],
  ['e_hci_6', M_HCI, 'c_hci_6', 'c_hci_3', 'example of'],
]

/** Fresh objects on every call (the store owns and freezes what it is given). */
export function buildStarterMaps(): Pick<TouIndex, 'maps' | 'concepts' | 'edges' | 'units'> {
  return {
    maps: MAPS.map((m) => ({ ...m })),
    concepts: CONCEPTS.map(([id, mapId, name, description, x, y, unitId]): Concept => ({
      id,
      mapId,
      name,
      description,
      x,
      y,
      ...(unitId ? { unitId } : {}),
    })),
    edges: EDGES.map(([id, mapId, from, to, label]): ConceptEdge => ({ id, mapId, from, to, label })),
    units: UNITS.map(([id, mapId, name]): Unit => ({ id, mapId, name, collapsed: false })),
  }
}
