// src/lib/sample/datasets/course.ts — the sample workspace a first-time visitor sees: 83 real files for the three starter
// maps (73 linked + 10 unlinked downloads). The same dataset is written to disk by scripts/generate-samples.mjs.
import type { SampleDataset, SampleDoc } from '@/lib/fs/sampleProvider'
import { splitPath } from '@/lib/model/paths'
import type { FileLink, FilePath, FileRecord, Id, WorkspaceFile } from '@/lib/model/types'
import { emptyIndex } from '@/lib/model/validate'
import type { SampleContent, SampleSection } from '@/lib/sample/builders'
import { CONCEPT_FACTS } from '@/lib/sample/facts'
import { buildStarterMaps } from '@/lib/sample/starter'

/** The file of the Jimmy flow: linked to BFS and Shortest Paths; the user links it to Dijkstra. */
export const BFS_NOTE_PATH: FilePath = 'Algorithms/Notes/BFS_shortest_paths.pdf'

export interface CourseRow {
  path: FilePath
  concept: Id // primary concept: the document text is about it
  label: string // '' for an unlinked download (then `concept` is only what the text is about)
  also?: Array<[conceptId: Id, label: string]> // further links
  title?: string // document title; default = file name without extension
  focus?: string // a paragraph only this file has (search cases, personal remarks)
  days?: number // modified this many days before the anchor; default 2 + (index % 8)
  starred?: true
  private?: true
  note?: true
}
const row = (path: FilePath, concept: Id, label: string, extra: Partial<CourseRow> = {}): CourseRow => ({
  path,
  concept,
  label,
  ...extra,
})

export const COURSE_ROWS: CourseRow[] = [
  /* ── Algorithms: 24 files (Graph Theory 4 · BFS 4 · DFS 3 · Sorting 3 · Shortest Paths 5 · Greedy 3 · Bellman–Ford 3 · Dijkstra 2) ── */
  row(BFS_NOTE_PATH, 'c_bfs', 'related to', {
    also: [['c_shortest', 'example of']],
    title: 'BFS & shortest paths',
    days: 1,
  }),
  row('Algorithms/Lectures/Lecture 7 — Graph Search.pdf', 'c_bfs', 'part of', {
    also: [['c_graph', 'part of']],
    days: 2,
  }),
  row('Algorithms/Notes/BFS notes.md', 'c_bfs', 'related to', {
    note: true,
    days: 3,
    focus: 'Things I keep forgetting: mark a node when it is added to the queue, not when it is removed.',
  }),
  row('Algorithms/Practice/Practice set 3.pdf', 'c_bfs', 'used for', { days: 4 }),
  row('Algorithms/Lectures/Lecture 9 — Dijkstra.pdf', 'c_dijkstra', 'part of', {
    also: [['c_shortest', 'example of']],
    starred: true,
    days: 2,
    focus:
      'Lecture 9 implements Dijkstra with a priority queue. The priority queue returns the closest frontier node in O(log V); every relaxation pushes a new entry, and stale entries are skipped when they leave the priority queue.',
  }),
  row('Algorithms/Notes/Dijkstra worked example.md', 'c_dijkstra', 'example of', { note: true, days: 2 }),
  row('Algorithms/Readings/Graph representations.pdf', 'c_graph', 'part of'),
  row('Algorithms/Notes/Adjacency lists.md', 'c_graph', 'example of'),
  row('Algorithms/Figures/graph-traversal.png', 'c_graph', 'example of'),
  row('Algorithms/Lectures/DFS walkthrough.pptx', 'c_dfs', 'part of'),
  row('Algorithms/Notes/Topological sort.md', 'c_dfs', 'used for', {
    focus:
      'A topological sort lists every task after its prerequisites. Run DFS and record the finishing time of each node; listing the nodes by decreasing finishing time gives a valid order.',
  }),
  row('Algorithms/Practice/Cycle detection.docx', 'c_dfs', 'used for'),
  row('Algorithms/Readings/Sorting overview.pdf', 'c_sorting', 'part of'),
  row('Algorithms/Lectures/Merge sort.pptx', 'c_sorting', 'example of', {
    focus:
      'Merge sort is the classic divide and conquer algorithm: divide the list in half, sort each half, and conquer by merging the two sorted halves in linear time.',
  }),
  row('Algorithms/Practice/Midterm 1 — graded.pdf', 'c_sorting', 'related to', {
    private: true,
    focus:
      'Score: 71 out of 100. Question 3 on sorting lost the most marks; revise stable sorting before the final exam.',
  }),
  row('Algorithms/Readings/Weighted graphs.pdf', 'c_shortest', 'part of'),
  row('Algorithms/Practice/Path reconstruction.docx', 'c_shortest', 'used for'),
  row('Algorithms/Notes/Exam revision.md', 'c_shortest', 'related to', {
    note: true,
    focus:
      'My plan: redo the three shortest path problems I got wrong, then explain each one aloud without notes.',
  }),
  row('Algorithms/Readings/Greedy strategies.pdf', 'c_greedy', 'part of'),
  row('Algorithms/Lectures/Minimum spanning trees.pptx', 'c_greedy', 'example of', {
    focus:
      'Kruskal’s algorithm is greedy: sort the edges by weight and add the cheapest edge that does not close a cycle. Kruskal needs a union–find structure for that test; Prim’s algorithm grows a single tree instead.',
  }),
  row('Algorithms/Practice/Interval scheduling.docx', 'c_greedy', 'example of'),
  row('Algorithms/Readings/Bellman–Ford examples.pdf', 'c_bellman', 'example of'),
  row('Algorithms/Practice/Relaxation rounds.docx', 'c_bellman', 'part of', {
    focus:
      'One more round after V − 1 is a test: if any distance still improves, the graph contains a negative cycle and no shortest path exists. Report the negative cycle instead of a distance.',
  }),
  row('Algorithms/Figures/bellman-ford-trace.jpg', 'c_bellman', 'example of'),

  /* ── Biology: 31 files ── */
  row('Biology/Readings/Course syllabus.pdf', 'c_bio_0', 'related to'),
  row('Biology/Practice/Biology study guide.docx', 'c_bio_0', 'used for'),
  row('Biology/Readings/Cell structure.pdf', 'c_bio_1', 'part of'),
  row('Biology/Lectures/Mitosis and meiosis.pptx', 'c_bio_1', 'part of'),
  row('Biology/Figures/cell-diagram.png', 'c_bio_1', 'example of'),
  row('Biology/Readings/Gene expression.pdf', 'c_bio_2', 'part of'),
  row('Biology/Notes/Mendelian inheritance.md', 'c_bio_2', 'example of'),
  row('Biology/Practice/Punnett squares.docx', 'c_bio_2', 'used for'),
  row('Biology/Notes/Ecology field notes.md', 'c_bio_3', 'related to', {
    note: true,
    focus:
      'Saturday field trip: wet meadow, ten quadrats, mostly buttercups. My count sheet is in the green folder.',
  }),
  row('Biology/Lectures/Population dynamics.pptx', 'c_bio_3', 'part of'),
  row('Biology/Practice/Lab report — feedback.docx', 'c_bio_3', 'related to', {
    private: true,
    focus:
      'Grade: B+. The sampling method was sound, but the discussion must explain the low count in quadrat seven.',
  }),
  row('Biology/Readings/Cellular energy.pdf', 'c_bio_4', 'part of'),
  row('Biology/Lectures/Glycolysis and the Krebs cycle.pptx', 'c_bio_4', 'part of'),
  row('Biology/Practice/ATP yield worksheet.docx', 'c_bio_4', 'used for', {
    focus:
      'Most ATP is made at the electron transport chain: electrons from NADH pass along the electron transport chain in the inner mitochondrial membrane and pump the protons that drive ATP synthase.',
  }),
  row('Biology/Readings/Photosynthesis reactions.pdf', 'c_bio_5', 'part of', {
    starred: true,
    focus:
      'The light reactions take place in the thylakoid membrane, where photosystems II and I pass electrons along. The thylakoid membrane also holds the ATP synthase that makes ATP.',
  }),
  row('Biology/Notes/Calvin cycle.md', 'c_bio_5', 'part of'),
  row('Biology/Figures/leaf-cross-section.jpg', 'c_bio_5', 'example of'),
  row('Biology/Readings/DNA replication.pdf', 'c_bio_6', 'part of'),
  row('Biology/Notes/Base pairing.md', 'c_bio_6', 'example of'),
  row('Biology/Practice/DNA sequencing.docx', 'c_bio_6', 'used for'),
  row('Biology/Lectures/RNA transcription.pptx', 'c_bio_7', 'part of'),
  row('Biology/Notes/mRNA and tRNA.md', 'c_bio_7', 'example of'),
  row('Biology/Lectures/Evolution overview.pptx', 'c_bio_8', 'part of', {
    focus:
      'Darwin’s classic case is the finch beaks of the Galápagos: in dry years only large seeds remain, birds with deeper beaks survive, and the finch beaks of the next generation are deeper on average.',
  }),
  row('Biology/Readings/Natural selection.pdf', 'c_bio_8', 'part of'),
  row('Biology/Notes/Speciation.md', 'c_bio_8', 'example of'),
  row('Biology/Readings/Protein synthesis.pdf', 'c_bio_9', 'part of', { also: [['c_bio_7', 'requires']] }),
  row('Biology/Practice/Enzymes.docx', 'c_bio_9', 'example of'),
  row('Biology/Readings/Organelles guide.pdf', 'c_bio_10', 'part of'),
  row('Biology/Notes/Mitochondria.md', 'c_bio_10', 'example of'),
  row('Biology/Lectures/Food webs.pptx', 'c_bio_11', 'example of'),
  row('Biology/Readings/Nutrient cycles.pdf', 'c_bio_11', 'part of'),

  /* ── HCI: 18 files ── */
  row('HCI/Readings/HCI course overview.pdf', 'c_hci_0', 'related to'),
  row('HCI/Lectures/Design principles.pptx', 'c_hci_0', 'part of'),
  row('HCI/Readings/Research methods.pdf', 'c_hci_1', 'part of'),
  row('HCI/Notes/Interview notes.md', 'c_hci_1', 'related to', {
    private: true,
    note: true,
    focus:
      'Participant 3 (second year, commuter) said the timetable app hides room changes; she photographs the notice board instead.',
  }),
  row('HCI/Lectures/Persona workshop.pptx', 'c_hci_1', 'used for'),
  row('HCI/Readings/Prototype critique.pdf', 'c_hci_2', 'related to'),
  row('HCI/Notes/Paper prototyping.md', 'c_hci_2', 'example of'),
  row('HCI/Figures/wireframe-sketch.png', 'c_hci_2', 'example of'),
  row('HCI/Practice/Lab 2 — Usability.pdf', 'c_hci_3', 'part of', {
    starred: true,
    focus:
      'Lab 2 uses the think-aloud protocol: ask each participant to say what they are looking at, trying and expecting. Remind them gently to keep talking; think-aloud comments show why a step went wrong.',
  }),
  row('HCI/Practice/Test plan template.docx', 'c_hci_3', 'used for'),
  row('HCI/Figures/usability-lab.jpg', 'c_hci_3', 'example of'),
  row('HCI/Lectures/Interaction patterns.pptx', 'c_hci_4', 'part of'),
  row('HCI/Notes/Feedback and affordances.md', 'c_hci_4', 'part of'),
  row('HCI/Practice/Design critique notes.docx', 'c_hci_4', 'related to'),
  row('HCI/Notes/Accessibility checklist.md', 'c_hci_5', 'used for', {
    focus:
      'Test every page with a screen reader. A screen reader reads headings, landmarks and labels aloud, so check that the order makes sense without looking at the screen.',
  }),
  row('HCI/Readings/Colour contrast.pdf', 'c_hci_5', 'part of'),
  row('HCI/Practice/Evaluation rubric.docx', 'c_hci_6', 'used for'),
  row('HCI/Readings/Heuristic evaluation.pdf', 'c_hci_6', 'example of', {
    also: [['c_hci_3', 'similar to']],
  }),

  /* ── Unlinked downloads: 10 lecture files with unhelpful names (the Unlinked inbox, R10) ── */
  row('Downloads/Lecture 7.pdf', 'c_bfs', '', { title: 'Lecture 7', days: 0 }),
  row('Downloads/Chapter 4.pdf', 'c_bio_4', '', { title: 'Chapter 4', days: 0 }),
  row('Downloads/HW3_solutions.pdf', 'c_dijkstra', '', { title: 'Homework 3 — solutions', days: 0 }),
  row('Downloads/lec12_slides.pptx', 'c_bio_5', '', { title: 'Lecture 12', days: 0 }),
  row('Downloads/reading_week3.pdf', 'c_hci_3', '', { title: 'Week 3 reading', days: 1 }),
  row('Downloads/notes (1).md', 'c_sorting', '', { title: 'Notes', days: 1 }),
  row('Downloads/handout_final.docx', 'c_bio_6', '', { title: 'Handout', days: 1 }),
  row('Downloads/tutorial 5.pdf', 'c_greedy', '', { title: 'Tutorial 5', days: 2 }),
  row('Downloads/scan_2026-11-03.pdf', 'c_hci_5', '', { title: 'Scanned pages', days: 2 }),
  row('Downloads/Untitled document.docx', 'c_bio_8', '', { title: 'Untitled document', days: 3 }),
]

/** R9 evidence: ten phrases a student remembers → the file that must be in the top 3 results. None is in a file name. */
export const SEARCH_CASES: Array<{ query: string; path: FilePath }> = [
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
/** R10 evidence: the ten unlinked downloads and the concept each one is about. */
export const SUGGESTION_CASES: Array<{ path: FilePath; conceptId: Id }> = COURSE_ROWS.filter(
  (r) => r.label === '',
).map((r) => ({ path: r.path, conceptId: r.concept }))

const BFS_NOTE: SampleContent = {
  title: 'BFS & shortest paths',
  sections: [
    {
      paragraphs: [
        'In an unweighted graph, BFS visits nodes in order of distance. The first time it reaches a node is along a shortest path.',
        'When edges have weights, this breaks. Use Dijkstra’s algorithm instead: a priority queue replaces the FIFO queue, so the closest frontier node is always explored first.',
      ],
    },
    {
      heading: 'Why it matters',
      paragraphs: [
        'On an unweighted graph the breadth-first levels are exactly the distances from the start node, so BFS already solves the shortest path problem there.',
      ],
    },
  ],
}

/** Document text: definition + two key points, the file's own paragraph, two more key points, a worked example. */
function contentOf(r: CourseRow, variant: number): SampleContent {
  if (r.path === BFS_NOTE_PATH) return BFS_NOTE
  const facts = CONCEPT_FACTS[r.concept]!
  const point = (n: number) => facts.points[(variant + n) % 4]!
  const sections: SampleSection[] = [{ heading: 'Overview', paragraphs: [facts.summary, point(0)] }]
  if (r.focus) sections.push({ heading: 'In this file', paragraphs: [r.focus] })
  sections.push({ heading: 'Key ideas', paragraphs: [point(1), point(2)] })
  sections.push({ heading: 'Worked example', paragraphs: [facts.example] })
  for (const [other] of r.also ?? [])
    sections.push({ heading: 'See also', paragraphs: [CONCEPT_FACTS[other]!.summary] })
  return { title: r.title ?? splitPath(r.path).base, sections }
}

function toDocs(rows: CourseRow[]): SampleDoc[] {
  const seen = new Map<Id, number>() // files so far per concept → rotates which key points a file shows
  return rows.map((r, i) => {
    const variant = seen.get(r.concept) ?? 0
    seen.set(r.concept, variant + 1)
    const { ext } = splitPath(r.path)
    const isImage = ext === 'png' || ext === 'jpg'
    return {
      path: r.path,
      daysAgo: r.days ?? 2 + (i % 8),
      minutes: i, // unique (size, modified) fingerprints
      ...(isImage ? { seed: i + 1 } : { content: contentOf(r, variant) }),
    }
  })
}

const RECENT: FilePath[] = [
  'Algorithms/Notes/BFS notes.md',
  'Algorithms/Practice/Practice set 3.pdf',
  'HCI/Practice/Lab 2 — Usability.pdf',
]

export const courseDataset: SampleDataset = {
  id: 'sample',
  name: 'Sample workspace',
  docs: toDocs(COURSE_ROWS),
  /** Starter maps, plus one record for every manifest file that exists in `files` (a student's own folder gets none). */
  buildIndex(files: readonly WorkspaceFile[], workspaceName = 'Sample workspace') {
    const index = { ...emptyIndex(workspaceName), ...buildStarterMaps() }
    const onDisk = new Map(files.map((f) => [f.path, f]))
    for (const r of COURSE_ROWS) {
      const file = onDisk.get(r.path)
      if (!file) continue
      const links: FileLink[] = r.label
        ? [[r.concept, r.label] as [Id, string], ...(r.also ?? [])].map(([conceptId, label]) => ({
            conceptId,
            label,
            createdAt: index.createdAt,
          }))
        : []
      const rec: FileRecord = { size: file.size, modified: file.modified, links }
      if (r.starred) rec.starred = true
      if (r.private) rec.private = true
      if (r.note) rec.note = true
      if (links.length || rec.starred || rec.private || rec.note) index.files[r.path] = rec
    }
    return index
  },
  initialLocal: (anchor) => ({
    recent: RECENT.map((path, i) => ({ path, openedAt: anchor - (i + 1) * 3_600_000 })),
    viewports: {},
    expanded: {},
  }),
}
