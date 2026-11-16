// src/lib/sample/datasets/scale.ts — the scale workspace (R8, R9 at 300+ files, PLAN D22): the 83 course documents with the
// starter maps, plus 500 generated files with 150 concepts in 6 units (map m_scale) = 583 files, plus the 50-concept /
// 80-edge fixture map (m_fifty) used for R5 and R6. Fully deterministic: no randomness, no clock.
import type { SampleDataset, SampleDoc } from '@/lib/fs/sampleProvider'
import type {
  Concept,
  ConceptEdge,
  FileLink,
  FilePath,
  Id,
  TouIndex,
  Unit,
  WorkspaceFile,
} from '@/lib/model/types'
import { RELATION_LABELS } from '@/lib/model/types'
import type { SampleContent } from '@/lib/sample/builders'
import { courseDataset } from '@/lib/sample/datasets/course'

export const M_SCALE = 'm_scale'
export const M_FIFTY = 'm_fifty'
export const SCALE_UNITS = 6
export const SCALE_PER_UNIT = 25
/** Generated files (the Unit 1…6 folders). */
export const SCALE_FILES = 500
/** Every file of the scale workspace: the 83 course documents + the 500 generated ones (PLAN D22). */
export const SCALE_TOTAL_FILES = courseDataset.docs.length + SCALE_FILES
/** The status bar and the sidebar add the file count themselves; the name must not repeat it. */
export const SCALE_NAME = 'Scale test'
/** The last generated files carry no link, so the Unlinked inbox has work in it at scale. */
export const SCALE_UNLINKED = 20
/** m_fifty ring radii by depth (PLAN D19: tight enough that 100 % zoom on c_f0 shows the first two rings and their labels). */
export const FIFTY_RINGS = [180, 360, 560, 760] as const
/** A generated file's minute offset starts here, so no fingerprint can equal a course file's (whose offsets are < 90). */
const MINUTE_OFFSET = 90

const TOPICS = ['Graphs', 'Sorting', 'Dynamic Programming', 'Greedy Methods', 'Number Theory', 'Complexity']
const WORDS = [
  ['vertex', 'edge', 'cycle', 'tree', 'path', 'degree', 'component', 'matching', 'flow', 'cut'],
  ['pivot', 'merge', 'heap', 'bucket', 'stable', 'comparison', 'inversion', 'partition', 'radix', 'run'],
  [
    'subproblem',
    'memo',
    'table',
    'recurrence',
    'overlap',
    'optimal',
    'knapsack',
    'sequence',
    'state',
    'transition',
  ],
  ['exchange', 'interval', 'deadline', 'coin', 'matroid', 'priority', 'schedule', 'cover', 'choice', 'proof'],
  [
    'prime',
    'modulo',
    'divisor',
    'congruence',
    'residue',
    'factor',
    'sieve',
    'totient',
    'inverse',
    'exponent',
  ],
  [
    'reduction',
    'class',
    'bound',
    'oracle',
    'certificate',
    'hardness',
    'tape',
    'verifier',
    'circuit',
    'space',
  ],
]
const EDGE_LABELS = RELATION_LABELS.slice(1) // part of, requires, example of, similar to, used for
const TAU = Math.PI * 2
const parentOf = (i: number) => Math.floor((i - 1) / 3)
const depthOf = (i: number) => (i === 0 ? 0 : i <= 3 ? 1 : i <= 12 ? 2 : i <= 39 ? 3 : 4)
const firstOfDepth = [0, 1, 4, 13, 40]

/** Radial tidy tree for the scale map (25 concepts per unit → depth ≤ 3): node i of a ternary tree (parent = floor((i − 1) / 3))
 *  sits on ring `depth`, centred over its children. */
function radial(i: number, cx: number, cy: number, radii: readonly number[]): { x: number; y: number } {
  const d = depthOf(i)
  if (d === 0) return { x: cx, y: cy }
  const angle = (TAU * (i - firstOfDepth[d]! + 0.5)) / 3 ** d - Math.PI / 2
  const r = radii[d - 1]!
  return { x: Math.round(cx + r * Math.cos(angle)), y: Math.round(cy + r * Math.sin(angle)) }
}

const scaleConceptId = (u: number, k: number): Id => `c_s${u}_${k}`
const scaleConceptName = (u: number, k: number) => `${TOPICS[u]} ${k + 1}`

function buildScaleMap(): Pick<TouIndex, 'concepts' | 'edges' | 'units'> {
  const concepts: Concept[] = []
  const edges: ConceptEdge[] = []
  const units: Unit[] = []
  let e = 0
  const edge = (from: Id, to: Id, label: string) =>
    edges.push({ id: `e_s${e++}`, mapId: M_SCALE, from, to, label })
  for (let u = 0; u < SCALE_UNITS; u++) {
    const unitId = `u_s${u}`
    units.push({ id: unitId, mapId: M_SCALE, name: `Unit ${u + 1} · ${TOPICS[u]}`, collapsed: false })
    const cx = 1100 + (u % 3) * 2300
    const cy = 1050 + Math.floor(u / 3) * 2200
    for (let k = 0; k < SCALE_PER_UNIT; k++) {
      const w = WORDS[u]!
      concepts.push({
        id: scaleConceptId(u, k),
        mapId: M_SCALE,
        name: scaleConceptName(u, k),
        description: `${TOPICS[u]}: ${w[k % 10]}, ${w[(k + 3) % 10]} and ${w[(k + 7) % 10]}.`,
        ...radial(k, cx, cy, [260, 560, 900]),
        unitId,
      })
      if (k > 0) edge(scaleConceptId(u, parentOf(k)), scaleConceptId(u, k), EDGE_LABELS[k % 5]!)
    }
    for (const [a, b] of [
      [3, 9],
      [5, 14],
      [7, 20],
    ] as const)
      edge(scaleConceptId(u, a), scaleConceptId(u, b), 'similar to')
  }
  for (let u = 0; u + 1 < SCALE_UNITS; u++) edge(scaleConceptId(u, 0), scaleConceptId(u + 1, 0), 'requires')
  return { concepts, edges, units }
}

/** Two node boxes are clear when their centres are this far apart on one axis ("Concept 50" is ≈ 142 × 56 at 15 px). */
const FIFTY_CLEAR_X = 160
const FIFTY_CLEAR_Y = 72
const FIFTY_PUSH = 10

/**
 * The fifty-concept map: node i of a ternary tree sits on ring FIFTY_RINGS[depth − 1] at the radial-tree angle. A ring of
 * 27 slots at r = 560 is tighter than a node is wide, so a node that would touch an earlier one is pushed outwards in
 * 10-unit steps until it is clear: the rings stay where D19 puts them and nothing overlaps.
 */
function fiftyPositions(cx: number, cy: number): Array<{ x: number; y: number }> {
  const placed: Array<{ x: number; y: number }> = []
  const clear = (p: { x: number; y: number }) =>
    placed.every((q) => Math.abs(p.x - q.x) >= FIFTY_CLEAR_X || Math.abs(p.y - q.y) >= FIFTY_CLEAR_Y)
  for (let i = 0; i < 50; i++) {
    const d = depthOf(i)
    if (d === 0) {
      placed.push({ x: cx, y: cy })
      continue
    }
    const angle = (TAU * (i - firstOfDepth[d]! + 0.5)) / 3 ** d - Math.PI / 2
    let r: number = FIFTY_RINGS[d - 1]!
    let p: { x: number; y: number }
    for (;;) {
      p = { x: Math.round(cx + r * Math.cos(angle)), y: Math.round(cy + r * Math.sin(angle)) }
      if (clear(p)) break
      r += FIFTY_PUSH
    }
    placed.push(p)
  }
  return placed
}

/** 50 concepts, exactly 80 edges (49 tree edges + 31 cross edges), all five labels. No units, no files. */
function buildFiftyMap(): Pick<TouIndex, 'concepts' | 'edges'> {
  const id = (i: number): Id => `c_f${i}`
  const positions = fiftyPositions(1100, 1100)
  const concepts: Concept[] = []
  const edges: ConceptEdge[] = []
  const pairs = new Set<string>()
  const add = (a: number, b: number) => {
    const key = a < b ? `${a}|${b}` : `${b}|${a}`
    if (a === b || pairs.has(key)) return
    pairs.add(key)
    edges.push({
      id: `e_f${edges.length}`,
      mapId: M_FIFTY,
      from: id(a),
      to: id(b),
      label: EDGE_LABELS[edges.length % 5]!,
    })
  }
  for (let i = 0; i < 50; i++) {
    concepts.push({
      id: id(i),
      mapId: M_FIFTY,
      name: `Concept ${i + 1}`,
      description: `Level ${depthOf(i)} of the 50-concept test map.`,
      ...positions[i]!,
    })
    if (i > 0) add(parentOf(i), i)
  }
  for (let j = 0; edges.length < 80; j++) add((7 * j + 5) % 50, (11 * j + 17) % 50)
  return { concepts, edges }
}

const KIND_OF = [
  ...Array.from({ length: 8 }, () => ['pdf', 'Lectures', 'lecture'] as const),
  ...Array.from({ length: 5 }, () => ['md', 'Notes', 'note'] as const),
  ...Array.from({ length: 3 }, () => ['docx', 'Practice', 'worksheet'] as const),
  ...Array.from({ length: 2 }, () => ['pptx', 'Slides', 'slide deck'] as const),
  ['png', 'Figures', 'figure'] as const,
  ['jpg', 'Figures', 'figure'] as const,
] // by i % 20 → 200 pdf · 125 md · 75 docx · 50 pptx · 25 png · 25 jpg

interface ScaleFile {
  path: FilePath
  u: number
  k: number
  i: number
  ext: string
  word: string
}
function scaleFiles(): ScaleFile[] {
  const out: ScaleFile[] = []
  for (let i = 0; i < SCALE_FILES; i++) {
    const u = i % SCALE_UNITS
    const k = (7 * i) % SCALE_PER_UNIT
    const [ext, folder, word] = KIND_OF[i % 20]!
    const path = `Unit ${u + 1}/${folder}/${scaleConceptName(u, k)} · ${String(i).padStart(3, '0')}.${ext}`
    out.push({ path, u, k, i, ext, word })
  }
  return out
}
function scaleContent(f: ScaleFile): SampleContent {
  const name = scaleConceptName(f.u, f.k)
  const w = WORDS[f.u]!
  const a = w[f.k % 10]!
  const b = w[(f.k + 3) % 10]!
  const c = w[(f.i + 5) % 10]!
  return {
    title: `${name} — ${f.word} ${f.i}`,
    sections: [
      {
        heading: 'Overview',
        paragraphs: [
          `This ${f.word} belongs to ${name} in unit ${f.u + 1}, ${TOPICS[f.u]}.`,
          `${name} is introduced through the ${a} and the ${b}, the two ideas the rest of the unit builds on.`,
        ],
      },
      {
        heading: 'Key ideas',
        paragraphs: [
          `Every ${a} in ${name} can be described by its ${c}; changing the ${c} changes the result.`,
          `Compare ${name} with ${scaleConceptName(f.u, (f.k + 1) % SCALE_PER_UNIT)}: both use the ${b}, but in a different order.`,
        ],
      },
      {
        heading: 'Practice',
        paragraphs: [`Exercise ${f.i}: explain the ${c} of a small ${a} in your own words.`],
      },
    ],
  }
}
function scaleLinks(f: ScaleFile, createdAt: string): FileLink[] {
  if (f.i >= SCALE_FILES - SCALE_UNLINKED) return [] // the last 20 files are unlinked
  const links: FileLink[] = [
    { conceptId: scaleConceptId(f.u, f.k), label: RELATION_LABELS[f.i % 6]!, createdAt },
  ]
  if (f.i % 3 === 0)
    links.push({ conceptId: scaleConceptId(f.u, (f.k + 1) % SCALE_PER_UNIT), label: 'related to', createdAt })
  if (f.i % 10 === 0)
    links.push({ conceptId: scaleConceptId((f.u + 1) % SCALE_UNITS, f.k), label: 'similar to', createdAt })
  return links
}

const generatedDocs = (): SampleDoc[] =>
  scaleFiles().map((f) => ({
    path: f.path,
    daysAgo: f.i % 60,
    minutes: MINUTE_OFFSET + f.i,
    ...(f.ext === 'png' || f.ext === 'jpg' ? { seed: f.i + 1 } : { content: scaleContent(f) }),
  }))

export const scaleDataset: SampleDataset = {
  id: 'scale',
  name: SCALE_NAME,
  /** The course folders (Algorithms, Biology, Downloads, HCI) first, then Unit 1…6. */
  docs: [...courseDataset.docs, ...generatedDocs()],
  /** Starter maps + course links (exactly what the sample workspace has), then m_scale, m_fifty and the generated links. */
  buildIndex(files: readonly WorkspaceFile[], workspaceName = SCALE_NAME) {
    const index = courseDataset.buildIndex(files, workspaceName)
    const scale = buildScaleMap()
    const fifty = buildFiftyMap()
    index.maps.push(
      {
        id: M_SCALE,
        name: 'Scale test',
        description: `${SCALE_UNITS * SCALE_PER_UNIT} concepts in ${SCALE_UNITS} units. ${SCALE_FILES - SCALE_UNLINKED} linked files; ${SCALE_UNLINKED} more wait in Unlinked.`,
        icon: 'Network',
      },
      {
        id: M_FIFTY,
        name: 'Fifty concepts',
        description: '50 concepts and 80 labelled edges.',
        icon: 'Waypoints',
      },
    )
    index.concepts.push(...scale.concepts, ...fifty.concepts)
    index.edges.push(...scale.edges, ...fifty.edges)
    index.units.push(...scale.units)
    const onDisk = new Map(files.map((f) => [f.path, f]))
    for (const f of scaleFiles()) {
      const file = onDisk.get(f.path)
      if (!file) continue
      const links = scaleLinks(f, index.createdAt)
      const isPrivate = f.i % 50 === 7
      const isNote = f.i % 50 === 8
      if (!links.length && !isPrivate && !isNote) continue
      index.files[f.path] = {
        size: file.size,
        modified: file.modified,
        links,
        ...(isPrivate ? { private: true as const } : {}),
        ...(isNote ? { note: true as const } : {}),
      }
    }
    return index
  },
  initialLocal: (anchor) => courseDataset.initialLocal!(anchor),
}
