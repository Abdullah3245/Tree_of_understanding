// src/lib/sample/builders.ts — turns sample text into REAL file bytes: PDF, DOCX, PPTX, PNG, JPEG and Markdown.
// Pure functions, no DOM, no Node APIs -> usable in the browser bundle, in Vitest and in scripts/*.mjs.
import { zipSync, zlibSync, strToU8 } from 'fflate'

export interface SampleSection {
  heading?: string
  paragraphs: string[]
}
export interface SampleContent {
  title: string
  sections: SampleSection[]
}

/* ------------------------------------------------------------------ PDF */

// Unicode -> WinAnsi (cp1252) codes for the punctuation the corpus uses. Anything else above 0xFF becomes '?'.
const WIN_ANSI: Record<string, number> = {
  '\u2018': 0x91,
  '\u2019': 0x92,
  '\u201c': 0x93,
  '\u201d': 0x94,
  '\u2022': 0x95,
  '\u2013': 0x96,
  '\u2014': 0x97,
  '\u2026': 0x85,
  '\u2122': 0x99,
  '\u20ac': 0x80,
}
const PDF_REPLACE: Array<[RegExp, string]> = [
  [/\u2192/g, '->'],
  [/\u2190/g, '<-'],
  [/\u2264/g, '<='],
  [/\u2265/g, '>='],
  [/\u2260/g, '!='],
  [/\u2212/g, '-'], // minus sign
  [/\u00a0/g, ' '],
]

function pdfText(input: string): string {
  let s = input
  for (const [re, to] of PDF_REPLACE) s = s.replace(re, to)
  let out = '('
  for (const ch of s) {
    const code = WIN_ANSI[ch] ?? ch.charCodeAt(0)
    if (ch === '(' || ch === ')' || ch === '\\') out += '\\' + ch
    else if (code >= 32 && code <= 126) out += ch
    else if (code > 126 && code <= 255) out += '\\' + code.toString(8).padStart(3, '0')
    else out += '?'
  }
  return out + ')'
}

export function wrapText(text: string, maxChars: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > maxChars) {
      lines.push(line)
      line = word
    } else line = line ? line + ' ' + word : word
  }
  if (line) lines.push(line)
  return lines
}

/** Letter-size, Helvetica, uncompressed PDF 1.4. One text line per Tj, so pdf.js returns clean lines. */
export function buildPdf(content: SampleContent): Uint8Array {
  type Line = { font: 'F1' | 'F2'; size: number; text: string; gap: number }
  const lines: Line[] = []
  for (const t of wrapText(content.title, 44)) lines.push({ font: 'F2', size: 20, text: t, gap: 26 })
  for (const section of content.sections) {
    if (section.heading) {
      lines.push({ font: 'F2', size: 13, text: section.heading, gap: 30 })
    }
    for (const p of section.paragraphs) {
      wrapText(p, 84).forEach((t, i) => lines.push({ font: 'F1', size: 11, text: t, gap: i === 0 ? 22 : 15 }))
    }
  }
  // paginate: y starts at 720, bottom margin 72
  const pages: string[] = []
  let y = 0
  let ops: string[] = []
  const flush = () => {
    if (ops.length) pages.push(ops.join('\n'))
    ops = []
  }
  for (const [i, l] of lines.entries()) {
    if (i === 0 || y - l.gap < 72) {
      flush()
      y = 720
    } else y -= l.gap
    ops.push(`BT /${l.font} ${l.size} Tf 72 ${y} Td ${pdfText(l.text)} Tj ET`)
  }
  flush()
  if (!pages.length) pages.push('')

  const objects: string[] = []
  const kids = pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>'
  objects[2] = `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  // Info strings are PDFDocEncoding, not WinAnsi -> keep the title ASCII-only there
  objects[5] = `<< /Title ${pdfText(content.title.replace(/[^\x20-\x7E]/g, '-'))} /Producer (Tree of Understanding sample builder) >>`
  pages.forEach((stream, i) => {
    objects[6 + i * 2] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`
    objects[7 + i * 2] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
  })

  let pdf = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'
  const offsets: number[] = []
  for (let n = 1; n < objects.length; n++) {
    offsets[n] = pdf.length
    pdf += `${n} 0 obj\n${objects[n]}\nendobj\n`
  }
  const xref = pdf.length
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`
  for (let n = 1; n < objects.length; n++) pdf += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  // every char is <= 0xFF, so one char == one byte and the offsets above are byte offsets
  return Uint8Array.from(pdf, (c) => c.charCodeAt(0))
}

/* ------------------------------------------------------------------ OOXML helpers */

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships'
const DOC_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

export function xmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
function rels(items: Array<[id: string, type: string, target: string]>): string {
  return (
    XML +
    `<Relationships xmlns="${REL_NS}">` +
    items
      .map(([id, type, target]) => `<Relationship Id="${id}" Type="${DOC_REL}/${type}" Target="${target}"/>`)
      .join('') +
    '</Relationships>'
  )
}
function zip(parts: Record<string, string>): Uint8Array {
  const files: Record<string, Uint8Array> = {}
  for (const [name, text] of Object.entries(parts)) files[name] = strToU8(text)
  // fixed mtime => byte-identical output on every run (stable size + SHA-256 for the sample workspace)
  return zipSync(files, { level: 6, mtime: new Date(2026, 0, 1, 12, 0, 0) })
}

/* ------------------------------------------------------------------ DOCX */

export function buildDocx(content: SampleContent): Uint8Array {
  const run = (text: string, rPr = '') =>
    `<w:r>${rPr}<w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r>`
  const para = (inner: string, pPr = '') => `<w:p>${pPr}${inner}</w:p>`
  let body = para(
    run(content.title, '<w:rPr><w:b/><w:sz w:val="40"/></w:rPr>'),
    '<w:pPr><w:spacing w:after="240"/></w:pPr>',
  )
  for (const s of content.sections) {
    if (s.heading)
      body += para(
        run(s.heading, '<w:rPr><w:b/><w:sz w:val="28"/></w:rPr>'),
        '<w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr>',
      )
    for (const p of s.paragraphs) body += para(run(p), '<w:pPr><w:spacing w:after="160"/></w:pPr>')
  }
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
  return zip({
    '[Content_Types].xml':
      XML +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '</Types>',
    '_rels/.rels': rels([['rId1', 'officeDocument', 'word/document.xml']]),
    'word/document.xml':
      XML +
      `<w:document xmlns:w="${W}"><w:body>${body}` +
      '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>' +
      '</w:body></w:document>',
  })
}

/* ------------------------------------------------------------------ PPTX */

const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'
const GROUP =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
  '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'

const THEME =
  XML +
  '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Tree of Understanding"><a:themeElements>' +
  '<a:clrScheme name="Arctic">' +
  '<a:dk1><a:srgbClr val="243C4C"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>' +
  '<a:dk2><a:srgbClr val="698696"/></a:dk2><a:lt2><a:srgbClr val="F4FCFB"/></a:lt2>' +
  '<a:accent1><a:srgbClr val="5289AD"/></a:accent1><a:accent2><a:srgbClr val="ACBCBF"/></a:accent2>' +
  '<a:accent3><a:srgbClr val="698696"/></a:accent3><a:accent4><a:srgbClr val="243C4C"/></a:accent4>' +
  '<a:accent5><a:srgbClr val="5289AD"/></a:accent5><a:accent6><a:srgbClr val="ACBCBF"/></a:accent6>' +
  '<a:hlink><a:srgbClr val="5289AD"/></a:hlink><a:folHlink><a:srgbClr val="698696"/></a:folHlink>' +
  '</a:clrScheme>' +
  '<a:fontScheme name="Office">' +
  '<a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>' +
  '<a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>' +
  '</a:fontScheme>' +
  '<a:fmtScheme name="Office">' +
  '<a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>' +
  '<a:lnStyleLst>' +
  '<a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>' +
  '<a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>' +
  '<a:ln w="28575"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>' +
  '</a:lnStyleLst>' +
  '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>' +
  '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>' +
  '</a:fmtScheme></a:themeElements></a:theme>'

function textBox(
  id: number,
  name: string,
  y: number,
  h: number,
  paragraphs: string[],
  size: number,
  bold: boolean,
): string {
  const ps = paragraphs
    .map(
      (t) =>
        `<a:p><a:r><a:rPr lang="en-US" sz="${size}"${bold ? ' b="1"' : ''} dirty="0"/><a:t>${xmlEscape(t)}</a:t></a:r></a:p>`,
    )
    .join('')
  return (
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr><a:xfrm><a:off x="685800" y="${y}"/><a:ext cx="7772400" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
    `<p:txBody><a:bodyPr wrap="square" rtlCol="0"><a:normAutofit/></a:bodyPr><a:lstStyle/>${ps}</p:txBody></p:sp>`
  )
}

/** One title slide + one slide per section (heading = slide title, paragraphs = lines). 4:3, single blank layout. */
export function buildPptx(content: SampleContent): Uint8Array {
  const slides: Array<{ title: string; lines: string[] }> = [
    { title: content.title, lines: [] },
    ...content.sections.map((s, i) => ({ title: s.heading ?? `Part ${i + 1}`, lines: s.paragraphs })),
  ]
  const parts: Record<string, string> = {}
  parts['[Content_Types].xml'] =
    XML +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>' +
    '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>' +
    '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>' +
    '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' +
    slides
      .map(
        (_, i) =>
          `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
      )
      .join('') +
    '</Types>'
  parts['_rels/.rels'] = rels([['rId1', 'officeDocument', 'ppt/presentation.xml']])
  parts['ppt/presentation.xml'] =
    XML +
    `<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>` +
    `<p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join('')}</p:sldIdLst>` +
    '<p:sldSz cx="9144000" cy="6858000" type="screen4x3"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>'
  parts['ppt/_rels/presentation.xml.rels'] = rels([
    ['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'],
    ['rId2', 'theme', 'theme/theme1.xml'],
    ...slides.map((_, i): [string, string, string] => [`rId${i + 3}`, 'slide', `slides/slide${i + 1}.xml`]),
  ])
  parts['ppt/theme/theme1.xml'] = THEME
  parts['ppt/slideMasters/slideMaster1.xml'] =
    XML +
    `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${GROUP}</p:spTree></p:cSld>` +
    '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>' +
    '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>'
  parts['ppt/slideMasters/_rels/slideMaster1.xml.rels'] = rels([
    ['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'],
    ['rId2', 'theme', '../theme/theme1.xml'],
  ])
  parts['ppt/slideLayouts/slideLayout1.xml'] =
    XML +
    `<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${GROUP}</p:spTree></p:cSld>` +
    '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>'
  parts['ppt/slideLayouts/_rels/slideLayout1.xml.rels'] = rels([
    ['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml'],
  ])
  slides.forEach((s, i) => {
    const first = i === 0
    parts[`ppt/slides/slide${i + 1}.xml`] =
      XML +
      `<p:sld ${NS}><p:cSld><p:spTree>${GROUP}` +
      textBox(2, 'Title', first ? 2514600 : 457200, 1143000, [s.title], first ? 4000 : 3200, true) +
      (s.lines.length ? textBox(3, 'Body', 1752600, 4419600, s.lines, 1800, false) : '') +
      '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'
    parts[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = rels([
      ['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'],
    ])
  })
  return zip(parts)
}

/* ------------------------------------------------------------------ PNG + JPEG */

let CRC_TABLE: Uint32Array | null = null
function crc32(bytes: Uint8Array): number {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      CRC_TABLE[n] = c >>> 0
    }
  }
  let crc = 0xffffffff
  for (const b of bytes) crc = CRC_TABLE[(crc ^ b) & 0xff]! ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  out.set(strToU8(type), 4)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

/** A real RGB PNG "figure": mint canvas, `nodes` navy/blue rounded boxes joined by silver lines. Seed varies the layout. */
export function buildPng(seed: number, width = 640, height = 400): Uint8Array {
  const px = new Uint8Array(width * height * 3)
  const fill = (x0: number, y0: number, w: number, h: number, [r, g, b]: [number, number, number]) => {
    for (let y = Math.max(0, y0); y < Math.min(height, y0 + h); y++)
      for (let x = Math.max(0, x0); x < Math.min(width, x0 + w); x++) {
        const o = (y * width + x) * 3
        px[o] = r
        px[o + 1] = g
        px[o + 2] = b
      }
  }
  fill(0, 0, width, height, [0xf4, 0xfc, 0xfb])
  let s = (seed * 2654435761) >>> 0 || 1
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
  const count = 4 + Math.floor(rnd() * 4)
  const pts = Array.from(
    { length: count },
    (_, i) =>
      [
        60 + Math.floor(rnd() * (width - 200)),
        40 + Math.floor(((i + rnd()) / count) * (height - 100)),
      ] as const,
  )
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1]!
    const [bx, by] = pts[i]!
    fill(ax + 40, ay + 14, 3, Math.max(3, by - ay), [0xac, 0xbc, 0xbf])
    fill(Math.min(ax, bx) + 40, by + 14, Math.abs(bx - ax) + 3, 3, [0xac, 0xbc, 0xbf])
  }
  pts.forEach(([x, y], i) => fill(x, y, 84, 30, i === 0 ? [0x52, 0x89, 0xad] : [0x24, 0x3c, 0x4c]))
  const raw = new Uint8Array((width * 3 + 1) * height)
  for (let y = 0; y < height; y++)
    raw.set(px.subarray(y * width * 3, (y + 1) * width * 3), y * (width * 3 + 1) + 1)
  const ihdr = new Uint8Array(13)
  const v = new DataView(ihdr.buffer)
  v.setUint32(0, width)
  v.setUint32(4, height)
  ihdr.set([8, 2, 0, 0, 0], 8) // 8-bit, RGB
  const sig = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
  const partsOut = [
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlibSync(raw, { level: 6 })),
    chunk('IEND', new Uint8Array(0)),
  ]
  const total = partsOut.reduce((n, p) => n + p.length, 0)
  const out = new Uint8Array(total)
  let off = 0
  for (const p of partsOut) {
    out.set(p, off)
    off += p.length
  }
  return out
}

/** A 400×250 baseline JPEG (the diagram that buildPng(3) draws, converted once with macOS `sips`, metadata removed). */
export const SAMPLE_JPEG_BASE64 =
  '/9j/4AAQSkZJRgABAQAASABIAAD/wAARCAD6AZADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QA' +
  'tRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6' +
  'Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJ' +
  'ytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQD' +
  'BAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElK' +
  'U1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX' +
  '2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9sAQwAMDAwMDAwUDAwUHRQUFB0nHR0dHScxJycnJycxOzExMTExMTs7Ozs7Ozs7R0dHR0dH' +
  'U1NTU1NdXV1dXV1dXV1d/9sAQwEODw8YFhgoFhYoYUI2QmFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFh' +
  'YWFhYWFhYWFh/90ABAAZ/9oADAMBAAIRAxEAPwD1GiiimSFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFAB' +
  'RRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAf/0PUaKKKZIUUUUAFFFFABRRRQ' +
  'AUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUU' +
  'UAFFFFABRRRQB//R9RooopkhRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFF' +
  'FFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFAH/9L1GiiimSFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFAB' +
  'RRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUANY4UkdhXCf25qf/PUf98r/AIV3b/cb6GvLh0rakk73' +
  'MKratY1v7c1P/nqP++V/wo/tzU/+eo/75X/CsmituVdjHmfc1v7c1P8A56j/AL5X/Cj+3NT/AOeo/wC+V/wrJoo5V2Dmfc1v7c1P' +
  '/nqP++V/wrd0O/urxpRcNu2gY4A659K4yun8Nffn+i/1qKkUovQunJuS1OsooormOoKKKKAP/9P1GiiimSFFFFABRRRQAUUUUAFF' +
  'FFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAIwypHqK47/AIRu8/56R/r/' +
  'AIV2VFVGbjsRKClucb/wjd3/AM9I/wBf8KP+EbvP+ekf6/4V2VFV7WRPsonExaBdSglZEGCRznt+FSf8I3d/89I/1/wrp7P7j/77' +
  'fzq3R7WQeyicb/wjd3/z0j/X/CtfSNMm09pDKytvAA257Z9a26KTqNqzGqaTugoooqDQKKKKAP/U9RooopkhRRRQAUUUUAFFFFAB' +
  'RRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUVQ1SaS2025uITteONmU9cECgC/RXj' +
  '/wDwlWu/8/H/AI4v+FH/AAlWu/8APx/44v8AhVcrJ5j2CivH/wDhKtd/5+P/ABxf8KP+Eq13/n4/8cX/AAo5WHMewUV4/wD8JVrv' +
  '/Px/44v+FH/CVa7/AM/H/ji/4UcrDmPVbP7j/wC+386t1yvhK+ub6ymkun3sJSAcAdQD2rqqljQUUUUDCiiigAooooA//9X1Giii' +
  'mSFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABWXrf/IHu/wDr' +
  'i/8AKtSqeoWz3ljPaxkBpUZQT0BIoQjwqiu0/wCEH1H/AJ7w/wDj3+FH/CD6j/z3h/8AHv8ACteZEWZxdFdmfBGogZ8+L/x7/CmR' +
  'eC9QljEizRAN67v8KOZBZnH0V2n/AAg+o/8APeH/AMe/wo/4QfUf+e8P/j3+FHMgszY8D/8AIPn/AOuv/sorta5/w7pE+j2skE7q' +
  '5d9wK5xjAHfFdBWb3LWwUUUUhhRRRQAUUUUAf//W9RooopkhRRRQAUUUUAFFFZp1jSQSDdwgjj74oA0qKzf7Z0j/AJ+4f++xR/bO' +
  'kf8AP3D/AN9iiwjSorN/tnSP+fuH/vsUf2zpH/P3D/32KLAaVFZv9s6R/wA/cP8A32Knt7+xu3KWs8crAZIVgTj8KALdFFFAwooo' +
  'oAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKAEb7p+lV7P/j1j+lWG+6fpVez/AOPWP6UAWaKKKACiiigA' +
  'ooooAKKKKACiiigD/9f1GiiimSFFFFABRRRQADrXgc/+vk/32/nXvg614HP/AK+T/fb+dXAiRFRRRVkhRRRQAV2XgggalNk4/c/+' +
  'zCuNrr/BcccuozLIoYCLPP8AvCk9hrc9Q3L6j86Ny+o/Oofslt/zzWj7Jbf881rI0Jty+o/OjcvqPzqH7Jbf881o+yW3/PNaAJty' +
  '+o/OjcvqPzqH7Jbf881o+yW3/PNaAJty+o/OjcvqPzqH7Jbf881o+yW3/PNaAJty+o/OjcvqPzqH7Jbf881o+yW3/PNaAJty+o/O' +
  'jcvqPzqH7Jbf881o+yW3/PNaAJty+o/OjcvqPzqH7Jbf881o+yW3/PNaAJty+o/OjcvqPzqH7Jbf881o+yW3/PNaAJty+o/Ojcvq' +
  'PzqH7Jbf881o+yW3/PNaAJty+o/OjcvqPzqH7Jbf881o+yW3/PNaAJty+o/OjcvqPzqH7Jbf881o+yW3/PNaAJty+o/OjcvqPzqH' +
  '7Jbf881o+yW3/PNaAJWZdp5HT1qGz/49Y/pS/ZLb/nmtTKqooVRgDoKAHUUUUAFFFFABRRRQAUUUUAFFFFAH/9D1GiiimSFFFFAB' +
  'RRRQAVinw7ojEs1qhJOT1/xraooAxP8AhHND/wCfRP1/xo/4RzQ/+fRP1/xrboouxWOcg8P6KzShrVDtfA69Pzqx/wAI5of/AD6J' +
  '+v8AjWhbffm/66H+VW6LsLGJ/wAI5of/AD6J+v8AjVu00rTrCQy2cKxMw2kjPTrWhRRcAooooGFFFFABRRRQAUUUUAFFFA60AGDR' +
  'g14Xd3FwLuYCV/8AWN/EfU+9V/tFx/z1f/vo/wCNVyEcx75g0YNeB/aLj/nq/wD30f8AGj7Rcf8APV/++j/jT5A5j3zBowa8D+0X' +
  'H/PV/wDvo/40faLj/nq//fR/xo5A5j3yivMvBcsr6nKHdmHkngkn+JfWvTahqxSdwooooGFFFFABRRRQAUUUUAFFFFABRRRQAUUU' +
  'UAFFFFABRRRQB//R9RooopkhRRRQAUUUUAFFFFABRRRQBVNqNzOsjruOSAaPsp/57SfnVqigRV+yn/ntJ+dH2U/89pPzq1RQBV+y' +
  'n/ntJ+dH2U/89pPzq1RQBV+yn/ntJ+dH2U/89pPzq1RQBV+yn/ntJ+dH2U/89pPzq1RQBV+yn/ntJ+dH2U/89pPzq1RQBV+yn/nt' +
  'J+dAtTn/AF0n51aooGeC3YxdTDr+8b+ZqCvUZfBenyyPK00oLsWP3e5z6VH/AMIPp3/Peb/x3/CtOZGfKzzKivTf+EH07/nvN/47' +
  '/hUMXgzT5GkUzS/I2B93/CjmQcrPOKK9N/4QfTv+e83/AI7/AIUf8IPp3/Peb/x3/CjmQcrMPwT/AMhSX/rif/Qlr1Cuf0nw7aaR' +
  'cNcwSO7MuzDYxgkHsB6V0FRJ3ZaQUUUUhhRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAf//S9RooopkhRRRQAUUUUAFF' +
  'FFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABVS2/1k/+/wD0q3VS2/1k/wDv/wBKBFuiiigYUUUUAFFFFABR' +
  'RRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAf/T9RooopkhRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFAB' +
  'RRRQAUUUUAFFFFABVS2/1k/+/wD0q3Xn+v63qGl3xis2VVfLHKg85x3ppXE2egUV5H/wl2uf89E/74FH/CXa5/z0T/vgU+Vi5keu' +
  'UV5H/wAJdrn/AD0T/vgUf8Jdrn/PRP8AvgUcrDmR65RXkf8Awl2uf89E/wC+BTk8Xa2XUGRMEgfcFHKw5ketUUUVJQUUUUAFFFFA' +
  'BRRRQAUUUUAFFFFABRRRQAUUUUAf/9T1GiiimSFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUU' +
  'UAFeW+M42TUY2P8AGhI/OvUq4/xJoF7q9zFNasgVE2neSDnOewNOO5L2PLqK67/hCtW/vw/99H/4mj/hCtW/vw/99H/4mtLomzOR' +
  'orrv+EK1b+/D/wB9H/4mj/hCtW/vw/8AfR/+JougszkadH/rF+o/nXWf8IVq39+H/vo//E05fBerKwYvDwQfvH/4mi6CzPUaKKKy' +
  'NAooooAKKKKACiiigAooooAKKKKACiiigAooooA//9X1GiiimSFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFF' +
  'FFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAf/1vUaKKKZIUUUUAFFFFAB' +
  'RRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQ' +
  'AUUUUAFFFFABRRRQB//Z'
/** A real JPEG. The COM segment carrying `comment` (placed after the JFIF header) gives every sample file unique bytes. */
export function buildJpeg(comment: string, base64: string = SAMPLE_JPEG_BASE64): Uint8Array {
  const bin = atob(base64)
  const src = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  const text = strToU8(comment.slice(0, 2000))
  const at = src[2] === 0xff && src[3] === 0xe0 ? 4 + ((src[4]! << 8) | src[5]!) : 2
  const out = new Uint8Array(src.length + 4 + text.length)
  out.set(src.subarray(0, at), 0)
  out.set([0xff, 0xfe, ((text.length + 2) >> 8) & 0xff, (text.length + 2) & 0xff], at)
  out.set(text, at + 4)
  out.set(src.subarray(at), at + 4 + text.length)
  return out
}

export function buildMarkdown(content: SampleContent): Uint8Array {
  let md = `# ${content.title}\n`
  for (const s of content.sections) {
    if (s.heading) md += `\n## ${s.heading}\n`
    for (const p of s.paragraphs) md += `\n${p}\n`
  }
  return strToU8(md)
}
