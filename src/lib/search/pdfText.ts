// src/lib/search/pdfText.ts — PDF bytes → text with pdf.js. The pdf.js entry point is passed in, so this file imports
// nothing heavy: the extract worker passes `getDocument` from 'pdfjs-dist', tests pass the legacy Node build.
import { cleanText, MAX_PDF_PAGES, MAX_TEXT_CHARS, type Extracted } from '@/lib/search/extractText'

interface PdfTextItem {
  str?: string
  hasEOL?: boolean
}
interface PdfPage {
  getTextContent(): Promise<{ items: PdfTextItem[] }>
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
export type GetDocument = (source: {
  data: Uint8Array
  verbosity: number
  useWorkerFetch: boolean
  disableFontFace: boolean
  useSystemFonts: boolean
  isOffscreenCanvasSupported: boolean
  isImageDecoderSupported: boolean
  useWasm: boolean
  stopAtErrors: boolean
}) => PdfLoadingTask

/** One '\f' between pages; a '\n' wherever pdf.js reports the end of a line. Stops after MAX_PDF_PAGES or MAX_TEXT_CHARS. */
export async function extractPdf(
  getDocument: GetDocument,
  bytes: Uint8Array,
  onPage?: () => Promise<void> | void,
): Promise<Extracted> {
  const task = getDocument({
    data: bytes,
    verbosity: 0,
    useWorkerFetch: false,
    disableFontFace: true,
    useSystemFonts: false,
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
    useWasm: false,
    stopAtErrors: false,
  })
  try {
    const pdf = await task.promise
    const pages: string[] = []
    let length = 0
    let cut = pdf.numPages > MAX_PDF_PAGES
    for (let n = 1; n <= Math.min(pdf.numPages, MAX_PDF_PAGES); n++) {
      const page = await pdf.getPage(n)
      const content = await page.getTextContent()
      let text = ''
      for (const item of content.items) {
        if (typeof item.str !== 'string') continue
        text += item.str
        if (item.hasEOL) text += '\n'
      }
      page.cleanup()
      pages.push(text)
      length += text.length
      if (length >= MAX_TEXT_CHARS) {
        cut ||= n < pdf.numPages
        break
      }
      await onPage?.()
    }
    const cleaned = cleanText(pages.join('\f'))
    return { text: cleaned.text, pages: pdf.numPages, truncated: cleaned.truncated || cut }
  } finally {
    await task.destroy()
  }
}
