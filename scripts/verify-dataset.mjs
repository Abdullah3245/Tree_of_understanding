// scripts/verify-dataset.mjs — independent check of a generated data folder. Parses every file with its own tiny readers
// (PDF xref + text operators, ZIP central directory, PNG chunks, JPEG markers), so it does not trust the builders.
// No npm dependencies (node:fs, node:zlib, node:crypto only).
// Usage: node scripts/verify-dataset.mjs <folder> [--expect course|scale|any] [--json]     exit code 1 when a check fails
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import zlib from 'node:zlib'
import { walkFolder } from './lib/walk-folder.mjs'

const TOU_FILENAME = 'tree-of-understanding.tou'
const PROFILES = {
  course: {
    total: 83,
    byExt: { pdf: 32, md: 17, docx: 15, pptx: 13, png: 3, jpg: 3 },
    topDirs: ['Algorithms', 'Biology', 'Downloads', 'HCI'],
    index: { maps: 3, concepts: 27, edges: 23, units: 8, records: 73 },
    // R9: each phrase must be extractable from its file (SEARCH_CASES in src/lib/sample/datasets/course.ts)
    phrases: [
      ['a priority queue replaces the FIFO queue', 'Algorithms/Notes/BFS_shortest_paths.pdf'],
      ['priority queue', 'Algorithms/Lectures/Lecture 9 — Dijkstra.pdf'],
      ['negative cycle', 'Algorithms/Practice/Relaxation rounds.docx'],
      ['finishing time', 'Algorithms/Notes/Topological sort.md'],
      ['divide and conquer', 'Algorithms/Lectures/Merge sort.pptx'],
      ['Kruskal', 'Algorithms/Lectures/Minimum spanning trees.pptx'],
      ['thylakoid membrane', 'Biology/Readings/Photosynthesis reactions.pdf'],
      ['electron transport chain', 'Biology/Practice/ATP yield worksheet.docx'],
      ['finch beaks', 'Biology/Lectures/Evolution overview.pptx'],
      ['think-aloud', 'HCI/Practice/Lab 2 — Usability.pdf'],
      ['screen reader', 'HCI/Notes/Accessibility checklist.md'],
    ],
  },
  // PLAN D22: the scale folder = the 83 course documents (with the starter maps) + 500 generated files (m_scale with
  // 150 concepts in 6 units, m_fifty with 50 concepts / 80 edges) = 583 files, so R9 runs on 300+ real documents.
  scale: {
    total: 583,
    byExt: { pdf: 232, md: 142, docx: 90, pptx: 63, png: 28, jpg: 28 },
    topDirs: [
      'Algorithms',
      'Biology',
      'Downloads',
      'HCI',
      'Unit 1',
      'Unit 2',
      'Unit 3',
      'Unit 4',
      'Unit 5',
      'Unit 6',
    ],
    folders: 46,
    index: { maps: 5, concepts: 227, edges: 270, units: 14, records: 553 },
    private: 13, // 3 course + 10 generated
    notes: 15, // 5 course + 10 generated
    phrases: null, // filled below: the course phrases, the course files are part of the scale folder
  },
}
PROFILES.scale.phrases = PROFILES.course.phrases

/* ------------------------------------------------------------------ readers */

const CP1252 = {
  0x80: '€',
  0x85: '…',
  0x91: '‘',
  0x92: '’',
  0x93: '“',
  0x94: '”',
  0x95: '•',
  0x96: '–',
  0x97: '—',
  0x99: '™',
}

/** Text PDF as written by buildPdf(): header, xref table whose offsets hit `N 0 obj`, trailer, uncompressed Tj strings. */
export function readPdf(buf) {
  const s = buf.toString('latin1')
  const problems = []
  if (!/^%PDF-1\.[0-7]\n/.test(s)) problems.push('missing %PDF-1.x header')
  const tail = /startxref\n(\d+)\n%%EOF\n?$/.exec(s)
  if (!tail)
    return {
      problems: [...problems, 'missing startxref / %%EOF'],
      pages: 0,
      text: '',
    }
  const xref = Number(tail[1])
  const head = /^xref\n0 (\d+)\n/.exec(s.slice(xref, xref + 32))
  if (!head)
    return {
      problems: [...problems, 'startxref does not point at an xref table'],
      pages: 0,
      text: '',
    }
  const count = Number(head[1])
  const table = s.slice(xref + head[0].length, xref + head[0].length + count * 20)
  for (let n = 0; n < count; n++) {
    const row = table.slice(n * 20, n * 20 + 20)
    const m = /^(\d{10}) (\d{5}) ([nf]) \n$/.exec(row)
    if (!m) problems.push(`xref row ${n} is not 20 bytes "oooooooooo ggggg n \\n"`)
    else if (n === 0 ? m[3] !== 'f' : !s.startsWith(`${n} 0 obj\n`, Number(m[1])))
      problems.push(`xref row ${n} does not point at "${n} 0 obj"`)
  }
  const trailer = s.slice(xref + head[0].length + count * 20)
  if (!new RegExp(`/Size ${count}\\b`).test(trailer))
    problems.push('trailer /Size does not match the xref table')
  if (!/\/Root \d+ 0 R/.test(trailer)) problems.push('trailer has no /Root')
  const pages = (s.match(/\/Type \/Page\b(?!s)/g) ?? []).length
  if (pages < 1) problems.push('no page object')
  let text = ''
  for (const m of s.matchAll(/<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)) {
    if (Number(m[1]) !== m[2].length) problems.push('a stream /Length does not match its data')
    for (const t of m[2].matchAll(/\(((?:\\.|[^\\()])*)\) Tj/g))
      text +=
        t[1].replace(/\\([0-7]{3})|\\(.)/g, (_, oct, ch) =>
          oct ? (CP1252[parseInt(oct, 8)] ?? String.fromCharCode(parseInt(oct, 8))) : ch,
        ) + ' '
  }
  return { problems, pages, text }
}

/** ZIP reader: end-of-central-directory record → central directory → local headers; stored + deflate; CRC-32 checked. */
export function readZip(buf) {
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--)
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  if (eocd === -1) throw new Error('not a ZIP file (no end-of-central-directory record)')
  const entries = buf.readUInt16LE(eocd + 10)
  let at = buf.readUInt32LE(eocd + 16)
  const parts = new Map()
  for (let n = 0; n < entries; n++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error('bad central directory entry')
    const method = buf.readUInt16LE(at + 10)
    const crc = buf.readUInt32LE(at + 16)
    const compSize = buf.readUInt32LE(at + 20)
    const size = buf.readUInt32LE(at + 24)
    const nameLen = buf.readUInt16LE(at + 28)
    const local = buf.readUInt32LE(at + 42)
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen)
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error(`bad local header for ${name}`)
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
    const raw = buf.subarray(start, start + compSize)
    const data = method === 0 ? raw : method === 8 ? zlib.inflateRawSync(raw) : null
    if (!data) throw new Error(`unsupported compression method ${method} for ${name}`)
    if (data.length !== size || zlib.crc32(data) !== crc)
      throw new Error(`size or CRC-32 mismatch for ${name}`)
    parts.set(name, data)
    at += 46 + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32)
  }
  return parts
}

const xmlText = (xml, tag) =>
  [...xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`, 'g'))]
    .map((m) =>
      m[1]
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&'),
    )
    .join(' ')

export function readDocx(buf) {
  const problems = []
  const parts = readZip(buf)
  for (const name of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml'])
    if (!parts.has(name)) problems.push(`missing part ${name}`)
  const types = parts.get('[Content_Types].xml')?.toString('utf8') ?? ''
  if (!types.includes('wordprocessingml.document.main+xml'))
    problems.push('content type of word/document.xml missing')
  if (!(parts.get('_rels/.rels')?.toString('utf8') ?? '').includes('Target="word/document.xml"'))
    problems.push('_rels/.rels does not target word/document.xml')
  const doc = parts.get('word/document.xml')?.toString('utf8') ?? ''
  if (!doc.includes('<w:body>') || !doc.includes('<w:sectPr>'))
    problems.push('document.xml has no body / sectPr')
  return { problems, text: xmlText(doc, 'w:t'), parts: parts.size }
}

export function readPptx(buf) {
  const problems = []
  const parts = readZip(buf)
  const required = [
    '[Content_Types].xml',
    '_rels/.rels',
    'ppt/presentation.xml',
    'ppt/_rels/presentation.xml.rels',
    'ppt/theme/theme1.xml',
    'ppt/slideMasters/slideMaster1.xml',
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    'ppt/slideLayouts/slideLayout1.xml',
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    'ppt/slides/slide1.xml',
  ]
  for (const name of required) if (!parts.has(name)) problems.push(`missing part ${name}`)
  const slides = [...parts.keys()].filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
  const listed = (
    parts
      .get('ppt/presentation.xml')
      ?.toString('utf8')
      .match(/<p:sldId /g) ?? []
  ).length
  if (listed !== slides.length)
    problems.push(`presentation.xml lists ${listed} slides, the package has ${slides.length}`)
  let text = ''
  for (let n = 1; n <= slides.length; n++) {
    const slide = parts.get(`ppt/slides/slide${n}.xml`)?.toString('utf8')
    if (!slide) problems.push(`slide numbering has a gap at ${n}`)
    else if (!parts.has(`ppt/slides/_rels/slide${n}.xml.rels`))
      problems.push(`slide${n} has no relationships part`)
    const t = slide ? xmlText(slide, 'a:t') : ''
    if (slide && !t.trim()) problems.push(`slide${n} has no text`)
    text += t + ' '
  }
  return { problems, text, slides: slides.length }
}

export function readPng(buf) {
  const problems = []
  if (!buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return { problems: ['bad PNG signature'], width: 0, height: 0 }
  let at = 8
  let width = 0
  let height = 0
  const idat = []
  const order = []
  while (at + 12 <= buf.length) {
    const length = buf.readUInt32BE(at)
    const type = buf.toString('latin1', at + 4, at + 8)
    const data = buf.subarray(at + 8, at + 8 + length)
    if (zlib.crc32(buf.subarray(at + 4, at + 8 + length)) !== buf.readUInt32BE(at + 8 + length))
      problems.push(`chunk ${type} has a wrong CRC-32`)
    order.push(type)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      if (length !== 13 || data[8] !== 8 || data[9] !== 2) problems.push('IHDR is not 8-bit RGB')
    }
    if (type === 'IDAT') idat.push(data)
    at += 12 + length
  }
  if (order[0] !== 'IHDR' || order.at(-1) !== 'IEND' || at !== buf.length)
    problems.push('chunk order is not IHDR … IEND')
  try {
    if (zlib.inflateSync(Buffer.concat(idat)).length !== (width * 3 + 1) * height)
      problems.push('IDAT does not inflate to (width × 3 + 1) × height bytes')
  } catch {
    problems.push('IDAT is not a valid zlib stream')
  }
  return { problems, width, height }
}

export function readJpeg(buf) {
  const problems = []
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return { problems: ['no SOI marker'], width: 0, height: 0 }
  if (buf.at(-2) !== 0xff || buf.at(-1) !== 0xd9) problems.push('no EOI marker at the end')
  let at = 2
  let width = 0
  let height = 0
  let comment = false
  while (at + 4 <= buf.length && buf[at] === 0xff) {
    const marker = buf[at + 1]
    const length = buf.readUInt16BE(at + 2)
    if (marker === 0xfe) comment = true
    if (marker === 0xc0 || marker === 0xc2) {
      height = buf.readUInt16BE(at + 5)
      width = buf.readUInt16BE(at + 7)
    }
    if (marker === 0xda) break // start of scan: entropy-coded data follows
    at += 2 + length
  }
  if (!width || !height) problems.push('no SOF0 / SOF2 frame header')
  if (!comment) problems.push('no COM segment (every sample JPEG carries its path there)')
  return { problems, width, height }
}

/* ------------------------------------------------------------------ run */

const args = process.argv.slice(2)
const folder = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--expect')
const expectName = args.includes('--expect') ? args[args.indexOf('--expect') + 1] : 'any'
const asJson = args.includes('--json')
if (!folder || !['course', 'scale', 'any'].includes(expectName)) {
  console.error('Usage: node scripts/verify-dataset.mjs <folder> [--expect course|scale|any] [--json]')
  process.exit(2)
}
const profile = PROFILES[expectName] ?? null
const results = []
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail })
const started = Date.now()

const files = await walkFolder(folder)
const byExt = {}
const textOf = new Map()
const broken = []
for (const f of files) {
  const ext = path.extname(f.path).slice(1).toLowerCase()
  byExt[ext] = (byExt[ext] ?? 0) + 1
  const buf = await fs.readFile(f.abs)
  let problems = []
  try {
    if (ext === 'pdf') {
      const pdf = readPdf(buf)
      problems = pdf.problems
      if (pdf.text.trim().length < 20) problems.push('fewer than 20 characters of extractable text')
      textOf.set(f.path, pdf.text)
    } else if (ext === 'docx' || ext === 'pptx') {
      const doc = ext === 'docx' ? readDocx(buf) : readPptx(buf)
      problems = doc.problems
      if (doc.text.trim().length < 20) problems.push('fewer than 20 characters of text')
      textOf.set(f.path, doc.text)
    } else if (ext === 'png') {
      const png = readPng(buf)
      problems = png.problems
      if (png.width !== 640 || png.height !== 400)
        problems.push(`expected 640×400, got ${png.width}×${png.height}`)
    } else if (ext === 'jpg' || ext === 'jpeg') {
      const jpg = readJpeg(buf)
      problems = jpg.problems
      if (jpg.width !== 400 || jpg.height !== 250)
        problems.push(`expected 400×250, got ${jpg.width}×${jpg.height}`)
    } else if (ext === 'md' || ext === 'txt') {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(buf)
      if (ext === 'md' && !text.startsWith('# ')) problems.push('does not start with a "# " heading')
      textOf.set(f.path, text)
    }
  } catch (e) {
    problems = [e instanceof Error ? e.message : String(e)]
  }
  for (const p of problems) broken.push(`${f.path}: ${p}`)
}

check(
  `every file parses as its format (${files.length} files)`,
  broken.length === 0,
  broken.slice(0, 8).join(' | '),
)
const stamps = new Set(files.map((f) => `${f.size}:${f.modified}`))
check(
  'every file has a unique (size, modified) fingerprint',
  stamps.size === files.length,
  `${stamps.size} of ${files.length}`,
)
const kinds = ['pdf', 'md', 'docx', 'pptx'].every((e) => byExt[e] > 0) && (byExt.png > 0 || byExt.jpg > 0)
check('contains PDF, MD, DOCX, PPTX and PNG/JPG', kinds, JSON.stringify(byExt))
check(
  'files sit in nested subfolders',
  files.some((f) => f.path.split('/').length >= 3),
)

if (profile) {
  check(`${profile.total} files`, files.length === profile.total, String(files.length))
  check(
    'files per type',
    JSON.stringify(byExt, Object.keys(byExt).sort()) ===
      JSON.stringify(profile.byExt, Object.keys(profile.byExt).sort()),
    JSON.stringify(byExt),
  )
  const top = [...new Set(files.map((f) => f.path.split('/')[0]))].sort()
  check(
    `top-level folders ${profile.topDirs.join(', ')}`,
    JSON.stringify(top) === JSON.stringify(profile.topDirs),
    top.join(', '),
  )
  if (profile.folders) {
    const dirs = new Set(files.map((f) => path.posix.dirname(f.path)))
    check(`${profile.folders} folders hold files`, dirs.size === profile.folders, String(dirs.size))
  }
  for (const [phrase, file] of profile.phrases) {
    const text = (textOf.get(file) ?? '').replace(/\s+/g, ' ').toLowerCase()
    check(`"${phrase}" is extractable from ${file}`, text.includes(phrase.toLowerCase()))
  }
}

const touText = await fs.readFile(path.join(folder, TOU_FILENAME), 'utf8').catch(() => null)
if (touText !== null) {
  let index = null
  try {
    index = JSON.parse(touText)
  } catch {
    /* reported below */
  }
  check(
    `${TOU_FILENAME} is JSON with format "tou", version 1`,
    index?.format === 'tou' && index?.version === 1,
  )
  if (index?.format === 'tou') {
    const onDisk = new Map(files.map((f) => [f.path, f]))
    const conceptIds = new Set(index.concepts.map((c) => c.id))
    const records = Object.entries(index.files)
    const stale = records.filter(
      ([p, r]) =>
        onDisk.get(p)?.size !== r.size || Math.abs((onDisk.get(p)?.modified ?? 0) - r.modified) > 2000,
    )
    check(
      'every record is keyed by the path of a file on disk with the same size and modified date',
      stale.length === 0,
      stale
        .slice(0, 3)
        .map(([p]) => p)
        .join(' | '),
    )
    const dangling = records.flatMap(([p, r]) =>
      r.links.filter((l) => !conceptIds.has(l.conceptId)).map(() => p),
    )
    check('every link points at an existing concept', dangling.length === 0, dangling.slice(0, 3).join(' | '))
    if (profile) {
      const got = {
        maps: index.maps.length,
        concepts: index.concepts.length,
        edges: index.edges.length,
        units: index.units.length,
        records: records.filter(([, r]) => r.links.length > 0).length,
      }
      check(
        `index holds ${JSON.stringify(profile.index)} (records = linked files)`,
        JSON.stringify(got) === JSON.stringify(profile.index),
        JSON.stringify(got),
      )
    }
    if (expectName === 'scale') {
      const scale = index.concepts.filter((c) => c.mapId === 'm_scale')
      const perUnit = index.units
        .filter((u) => u.mapId === 'm_scale')
        .map((u) => scale.filter((c) => c.unitId === u.id).length)
      check(
        'map m_scale: 150 concepts in 6 units of 25',
        scale.length === 150 && perUnit.length === 6 && perUnit.every((n) => n === 25),
        perUnit.join(','),
      )
      const fifty = index.concepts.filter((c) => c.mapId === 'm_fifty').length
      const fiftyEdges = index.edges.filter((e) => e.mapId === 'm_fifty')
      const labels = new Set(fiftyEdges.map((e) => e.label))
      const five = ['part of', 'requires', 'example of', 'similar to', 'used for'].every((l) => labels.has(l))
      check(
        'map m_fifty: 50 concepts, 80 edges, all five labels',
        fifty === 50 && fiftyEdges.length === 80 && five,
        `${fifty} / ${fiftyEdges.length} / ${[...labels].join(', ')}`,
      )
      const privateCount = records.filter(([, r]) => r.private).length
      const noteCount = records.filter(([, r]) => r.note).length
      check(
        `${profile.private} private files and ${profile.notes} notes`,
        privateCount === profile.private && noteCount === profile.notes,
        `${privateCount} private · ${noteCount} notes`,
      )
    }
  }
} else if (expectName === 'scale') {
  check(`${TOU_FILENAME} exists (run generate-scale with --with-index)`, false)
}

const failed = results.filter((r) => !r.ok)
if (asJson)
  console.log(
    JSON.stringify(
      {
        folder: path.resolve(folder),
        files: files.length,
        byExt,
        ms: Date.now() - started,
        results,
      },
      null,
      2,
    ),
  )
else {
  for (const r of results)
    console.log(`${r.ok ? 'ok  ' : 'FAIL'}  ${r.name}${r.ok || !r.detail ? '' : `  → ${r.detail}`}`)
  console.log(
    `${failed.length === 0 ? 'PASS' : 'FAIL'}  ${results.length - failed.length}/${results.length} checks, ${files.length} files, ${Date.now() - started} ms  (${path.resolve(folder)})`,
  )
}
process.exit(failed.length === 0 ? 0 : 1)
