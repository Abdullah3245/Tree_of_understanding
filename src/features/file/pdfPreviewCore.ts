// src/features/file/pdfPreviewCore.ts — the first pages of a PDF as plain text, for the file panel preview.
// pdf.js is passed in (the preview worker passes the browser build, tests pass the legacy Node build), so this module
// imports nothing heavy. Unlike search extraction it stops as soon as there is enough text for a preview.
import { cleanText } from '@/lib/search/extractText'

interface PdfTextItem {
  str?: string
  hasEOL?: boolean
}
interface PdfPage {
  getTextContent(): Promise<{ items: unknown[] }>
  cleanup(): unknown
}
interface PdfDocument {
  numPages: number
  getPage(n: number): Promise<PdfPage>
}
interface PdfLoadingTask {
  promise: Promise<PdfDocument>
  destroy(): Promise<void>
}
export type PreviewGetDocument = (source: {
  data: Uint8Array
  verbosity: number
  useWorkerFetch: boolean
  disableFontFace: boolean
  useSystemFonts: boolean
  isOffscreenCanvasSupported: boolean
  stopAtErrors: boolean
}) => PdfLoadingTask

/** Enough for the 700-character preview plus a margin for headings that get folded away. */
export const PDF_PREVIEW_CHARS = 2400
export const PDF_PREVIEW_PAGES = 6

/**
 * Reads pages until there is enough text, one '\n' per text line. pdf.js reports line ends but not paragraph breaks,
 * so `reflowLines` rebuilds paragraphs afterwards.
 */
export async function readPdfPreview(getDocument: PreviewGetDocument, bytes: Uint8Array): Promise<string> {
  const task = getDocument({
    data: bytes,
    verbosity: 0,
    useWorkerFetch: false,
    disableFontFace: true,
    useSystemFonts: false,
    isOffscreenCanvasSupported: false,
    stopAtErrors: false,
  })
  try {
    const pdf = await task.promise
    const lines: string[] = []
    let length = 0
    for (let n = 1; n <= Math.min(pdf.numPages, PDF_PREVIEW_PAGES) && length < PDF_PREVIEW_CHARS; n++) {
      const page = await pdf.getPage(n)
      const content = await page.getTextContent()
      let line = ''
      for (const raw of content.items) {
        const item = raw as PdfTextItem
        if (typeof item.str !== 'string') continue
        line += item.str
        if (item.hasEOL) {
          lines.push(line)
          length += line.length
          line = ''
        }
      }
      if (line) lines.push(line)
      lines.push('') // page break = paragraph break
      page.cleanup()
    }
    return reflowLines(lines)
  } finally {
    await task.destroy()
  }
}

/**
 * Joins wrapped lines back into paragraphs. A line ends its paragraph when it is blank, when it is clearly shorter
 * than the page's usual line and ends a sentence, or when it looks like a heading (short, no final punctuation).
 */
export function reflowLines(lines: readonly string[]): string {
  const trimmed = lines.map((l) => l.replace(/\s+/g, ' ').trim())
  const widths = trimmed.filter((l) => l.length > 0).map((l) => l.length)
  const full = widths.length ? Math.max(...widths) : 0
  const paragraphs: string[] = []
  let current = ''
  const flush = () => {
    if (current) paragraphs.push(current)
    current = ''
  }
  for (const line of trimmed) {
    if (!line) {
      flush()
      continue
    }
    const heading = line.length < 60 && !/[.,;:!?)]$/.test(line) && line.length < full * 0.75
    if (heading) {
      flush()
      paragraphs.push(line)
      continue
    }
    current = current ? `${current} ${line}` : line
    if (/[.!?:”"’)]$/.test(line) && line.length < full * 0.8) flush()
  }
  flush()
  return cleanText(paragraphs.join('\n')).text
}
