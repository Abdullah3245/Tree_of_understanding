// src/features/file/preview.worker.ts — module worker that reads the first pages of a PDF for the file panel preview.
// pdf.js runs with its "fake worker": importing pdf.worker.mjs on this thread makes getDocument() skip `new Worker()`,
// so there is no workerSrc, no CDN and no nested worker (R11: nothing leaves the machine).
import { getDocument } from 'pdfjs-dist'
import 'pdfjs-dist/build/pdf.worker.mjs'
import { readPdfPreview, type PreviewGetDocument } from './pdfPreviewCore'

interface PreviewRequest {
  type: 'tou-preview'
  id: number
  data: ArrayBuffer
}

const ctx = self as unknown as {
  postMessage(message: unknown): void
  addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void
}

function isRequest(v: unknown): v is PreviewRequest {
  return typeof v === 'object' && v !== null && (v as { type?: unknown }).type === 'tou-preview'
}

ctx.addEventListener('message', (event) => {
  const req = event.data
  if (!isRequest(req)) return // pdf.worker.mjs listens on this scope too
  void readPdfPreview(getDocument as unknown as PreviewGetDocument, new Uint8Array(req.data)).then(
    (text) => ctx.postMessage({ type: 'tou-preview-done', id: req.id, ok: true, text }),
    (error: unknown) =>
      ctx.postMessage({
        type: 'tou-preview-done',
        id: req.id,
        ok: false,
        text: error instanceof Error ? error.name : 'Error',
      }),
  )
})
