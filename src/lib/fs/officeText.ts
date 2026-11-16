// src/lib/fs/officeText.ts — text of a DOCX / PPTX without any Office library: unzip (fflate) and read the XML runs.
import { strFromU8, unzipSync } from 'fflate'

export interface TextSection {
  heading?: string
  paragraphs: string[]
}
const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
}
const unescapeXml = (s: string) =>
  s
    .replace(/&(amp|lt|gt|quot|apos);/g, (m) => ENTITIES[m]!)
    .replace(/&#(x?)([0-9a-fA-F]+);/g, (_, hex: string, code: string) =>
      String.fromCodePoint(parseInt(code, hex ? 16 : 10)),
    )
function paragraphs(xml: string, para: RegExp, run: RegExp): string[] {
  const out: string[] = []
  for (const p of xml.match(para) ?? []) {
    const text = unescapeXml([...p.matchAll(run)].map((m) => m[1] ?? '').join(''))
      .replace(/\s+/g, ' ')
      .trim()
    if (text) out.push(text)
  }
  return out
}
/** DOCX → one section of paragraphs. PPTX → one section per slide (first text = heading). Throws on a file that is not a zip. */
export function extractOfficeText(bytes: Uint8Array, kind: 'docx' | 'pptx'): TextSection[] {
  const wanted = kind === 'docx' ? /^word\/document\.xml$/ : /^ppt\/slides\/slide\d+\.xml$/
  const parts = unzipSync(bytes, { filter: (f) => wanted.test(f.name) })
  if (kind === 'docx') {
    const xml = parts['word/document.xml']
    return xml
      ? [
          {
            paragraphs: paragraphs(
              strFromU8(xml),
              /<w:p[ >][\s\S]*?<\/w:p>/g,
              /<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>/g,
            ),
          },
        ]
      : []
  }
  return Object.keys(parts)
    .sort((a, b) => Number(/\d+/.exec(a)![0]) - Number(/\d+/.exec(b)![0]))
    .map((name) => {
      const [heading, ...rest] = paragraphs(
        strFromU8(parts[name]!),
        /<a:p>[\s\S]*?<\/a:p>/g,
        /<a:t>([\s\S]*?)<\/a:t>/g,
      )
      return heading === undefined ? { paragraphs: [] } : { heading, paragraphs: rest }
    })
}
