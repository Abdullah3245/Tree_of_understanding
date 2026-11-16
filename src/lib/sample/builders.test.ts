import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  buildDocx,
  buildJpeg,
  buildMarkdown,
  buildPdf,
  buildPng,
  buildPptx,
  type SampleContent,
} from '@/lib/sample/builders'

describe('sample builders produce real files', () => {
  const content: SampleContent = {
    title: 'Lecture 9 — Dijkstra',
    sections: [
      {
        heading: 'Priority queue',
        paragraphs: [
          'Dijkstra’s algorithm keeps the frontier in a priority queue (a “min-heap”).',
          'Cost: O((V + E) log V).',
        ],
      },
    ],
  }
  it('pdf: header, xref offsets and trailer are consistent', () => {
    const bytes = buildPdf(content)
    const text = Array.from(bytes, (b) => String.fromCharCode(b)).join('')
    expect(text.startsWith('%PDF-1.4\n')).toBe(true)
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true)
    const xref = Number(/startxref\n(\d+)\n/.exec(text)![1])
    expect(text.slice(xref, xref + 4)).toBe('xref')
    const offsets = [...text.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]))
    offsets.forEach((off, i) => expect(text.slice(off, off + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`))
    expect(text).toContain(
      '(Dijkstra\\222s algorithm keeps the frontier in a priority queue \\(a \\223min-heap\\224\\).) Tj',
    )
    expect(bytes.every((b) => b <= 0xff)).toBe(true)
  })
  it('docx and pptx: valid zip packages, deterministic bytes, text present', () => {
    const docx = unzipSync(buildDocx(content))
    expect(Object.keys(docx)).toEqual(['[Content_Types].xml', '_rels/.rels', 'word/document.xml'])
    expect(strFromU8(docx['word/document.xml']!)).toContain(
      'Dijkstra’s algorithm keeps the frontier in a priority queue',
    )
    const pptx = unzipSync(buildPptx(content))
    expect(Object.keys(pptx).filter((n) => /slides\/slide\d+\.xml$/.test(n))).toHaveLength(2)
    expect(strFromU8(pptx['ppt/slides/slide2.xml']!)).toContain('<a:t>Priority queue</a:t>')
    expect(buildDocx(content)).toEqual(buildDocx(content))
    expect(buildPptx(content)).toEqual(buildPptx(content))
  })
  it('png, jpeg, markdown', () => {
    const png = buildPng(3)
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    expect(buildPng(3)).toEqual(png)
    expect(buildPng(4)).not.toEqual(png)
    const a = buildJpeg('figure-a'),
      b = buildJpeg('figure-bb')
    expect([a[0], a[1], a[2], a[3]]).toEqual([0xff, 0xd8, 0xff, 0xe0]) // SOI + JFIF header stay first
    expect([a[20], a[21]]).toEqual([0xff, 0xfe]) // then the COM segment that makes the file unique
    expect([a.at(-2), a.at(-1)]).toEqual([0xff, 0xd9])
    expect(b.length).toBe(a.length + 1)
    expect(strFromU8(buildMarkdown(content))).toBe(
      '# Lecture 9 — Dijkstra\n\n## Priority queue\n\nDijkstra’s algorithm keeps the frontier in a priority queue (a “min-heap”).\n\nCost: O((V + E) log V).\n',
    )
  })
  it('a 70-file sample corpus builds in well under 300 ms', () => {
    const t = performance.now()
    for (let i = 0; i < 30; i++) buildPdf(content)
    for (let i = 0; i < 12; i++) buildDocx(content)
    for (let i = 0; i < 12; i++) buildPptx(content)
    for (let i = 0; i < 6; i++) buildPng(i)
    expect(performance.now() - t).toBeLessThan(300)
  })
})
