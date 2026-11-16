// e2e/support/data.ts — the numbers and names the end-to-end tests expect from the bundled data sets.
// Pure constants (no imports) so that src/test/e2e-data.test.ts can check them against the real data sets:
// when the sample data changes, that unit test fails first and says which constant to update.

export const NOTE = {
  path: 'Algorithms/Notes/BFS_shortest_paths.pdf',
  name: 'BFS_shortest_paths.pdf',
  phrase: 'a priority queue replaces the FIFO queue', // extractable from the PDF; the preview must show it
}

export const COURSE = {
  files: 83,
  linked: 73,
  unlinked: 10,
  starred: 3,
  kinds: { pdf: 32, markdown: 17, docx: 15, pptx: 13, image: 6 },
  maps: {
    m_algorithms: { name: 'Algorithms', concepts: 8, edges: 6, files: 24, links: 27 },
    m_biology: { name: 'Biology', concepts: 12, edges: 11, files: 31, links: 32 },
    m_hci: { name: 'HCI', concepts: 7, edges: 6, files: 18, links: 19 },
  },
  conceptNames: [
    'Graph Theory',
    'BFS',
    'DFS',
    'Sorting',
    'Shortest Paths',
    'Greedy',
    'Bellman–Ford',
    'Dijkstra',
  ],
  bfsFiles: ['Lecture 7 — Graph Search.pdf', 'BFS notes.md', 'BFS_shortest_paths.pdf', 'Practice set 3.pdf'],
  dijkstraFiles: ['Lecture 9 — Dijkstra.pdf', 'Dijkstra worked example.md'],
  sortingFiles: ['Merge sort.pptx', 'Midterm 1 — graded.pdf', 'Sorting overview.pdf'],
  greedyFiles: 3,
  // Focus set of BFS (R6): bright = selected + neighbours within `depth` hops + path to the root
  bfsBright: {
    1: ['BFS', 'Graph Theory', 'Shortest Paths'],
    2: ['BFS', 'Graph Theory', 'Shortest Paths', 'DFS', 'Bellman–Ford', 'Dijkstra'],
  },
  privatePaths: [
    'Algorithms/Practice/Midterm 1 — graded.pdf',
    'Biology/Practice/Lab report — feedback.docx',
    'HCI/Notes/Interview notes.md',
  ],
  notePaths: [
    'Algorithms/Notes/BFS notes.md',
    'Algorithms/Notes/Dijkstra worked example.md',
    'Algorithms/Notes/Exam revision.md',
    'Biology/Notes/Ecology field notes.md',
    'HCI/Notes/Interview notes.md',
  ],
  // Demo mode (R11): 3 private files disappear everywhere, 4 note previews are blurred (the fifth note is private)
  demo: { hidden: 3, blurred: 4, files: 80, algorithmsFiles: 23, sortingFiles: 2, name: 'Demo Student' },
  studentName: 'Jimmy Chen',
  pdfInAlgorithms: 10,
}

/** R9: the expected file must be among the first three results for at least 9 of these 10. */
export const SEARCH_CASES = [
  { query: 'priority queue', path: 'Algorithms/Lectures/Lecture 9 — Dijkstra.pdf' },
  { query: 'negative cycle', path: 'Algorithms/Practice/Relaxation rounds.docx' },
  { query: 'finishing time', path: 'Algorithms/Notes/Topological sort.md' },
  { query: 'divide and conquer', path: 'Algorithms/Lectures/Merge sort.pptx' },
  { query: 'Kruskal', path: 'Algorithms/Lectures/Minimum spanning trees.pptx' },
  { query: 'thylakoid membrane', path: 'Biology/Readings/Photosynthesis reactions.pdf' },
  { query: 'electron transport chain', path: 'Biology/Practice/ATP yield worksheet.docx' },
  { query: 'finch beaks', path: 'Biology/Lectures/Evolution overview.pptx' },
  { query: 'think-aloud', path: 'HCI/Practice/Lab 2 — Usability.pdf' },
  { query: 'screen reader', path: 'HCI/Notes/Accessibility checklist.md' },
]

/** R9 tokens: number of files each query must list in the sample workspace (Demo mode off). Single-word values only. */
export const TOKEN_CASES = [
  { query: 'type:pdf', count: 32 },
  { query: 'concept:BFS', count: 4 },
  { query: 'map:Biology', count: 31 },
  { query: 'is:starred', count: 3 },
  { query: 'is:unlinked', count: 10 },
  { query: 'rel:requires', count: 1 },
  { query: 'type:pdf concept:BFS', count: 3 },
]

/** R10: the top suggestion in the Unlinked inbox must be this concept for at least 8 of these 10. */
export const SUGGESTION_CASES = [
  { path: 'Downloads/Lecture 7.pdf', conceptId: 'c_bfs' },
  { path: 'Downloads/Chapter 4.pdf', conceptId: 'c_bio_4' },
  { path: 'Downloads/HW3_solutions.pdf', conceptId: 'c_dijkstra' },
  { path: 'Downloads/lec12_slides.pptx', conceptId: 'c_bio_5' },
  { path: 'Downloads/reading_week3.pdf', conceptId: 'c_hci_3' },
  { path: 'Downloads/notes (1).md', conceptId: 'c_sorting' },
  { path: 'Downloads/handout_final.docx', conceptId: 'c_bio_6' },
  { path: 'Downloads/tutorial 5.pdf', conceptId: 'c_greedy' },
  { path: 'Downloads/scan_2026-11-03.pdf', conceptId: 'c_hci_5' },
  { path: 'Downloads/Untitled document.docx', conceptId: 'c_bio_8' },
]

/** PLAN D22: the scale workspace = the 83 course files (starter maps included) + 500 generated files. */
export const SCALE = {
  files: 583,
  generated: 500,
  linked: 553,
  unlinked: 30,
  privateFiles: 13,
  notes: 15,
  folders: 46,
  concepts: 227,
  maps: 5,
  m_scale: {
    concepts: 150,
    edges: 167,
    units: 6,
    perUnit: 25,
    files: 480,
    links: 688,
    firstConcept: 'Graphs 1',
  },
  m_fifty: { concepts: 50, edges: 80, firstConcept: 'Concept 1' },
}

/** R5: every one of these labels appears on an edge of the fifty-concept map. */
export const EDGE_LABELS = ['part of', 'requires', 'example of', 'similar to', 'used for']
/** R2: the palette, the icons and the component matrix of the styles screen. */
export const PALETTE = ['#5289AD', '#ACBCBF', '#243C4C', '#F4FCFB', '#698696']
export const ICONS = [
  'home',
  'map',
  'folder',
  'file',
  'search',
  'link',
  'unlink',
  'lock',
  'shield',
  'star',
  'filter',
  'upload',
  'zoom',
]
export const COMPONENTS = ['button-primary', 'button-secondary', 'chip', 'toggle', 'file-row', 'concept-node']
export const STATES = ['default', 'hover', 'selected', 'disabled']
