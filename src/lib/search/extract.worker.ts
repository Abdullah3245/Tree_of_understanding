// src/lib/search/extract.worker.ts — module worker: file bytes → plain text (plan 40 §2.2). One job at a time.
// pdf.js runs here with its "fake worker": importing pdf.worker.mjs on this same thread makes getDocument() skip
// `new Worker(…)`, so there is no workerSrc, no CDN and no nested worker. pdf.js is given bytes only — no URL, no font,
// no cMap, no wasm — so extraction makes zero network requests.
import { getDocument } from 'pdfjs-dist'
import 'pdfjs-dist/build/pdf.worker.mjs'
import { extractNonPdf, type Extracted } from '@/lib/search/extractText'
import { extractPdf, type GetDocument } from '@/lib/search/pdfText'
import { failureOf, isExtractRequest, type ExtractRequest, type ExtractResponse } from '@/lib/search/protocol'

const scope = self as unknown as {
  postMessage(message: ExtractResponse): void
  addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void
}

let chain: Promise<void> = Promise.resolve()

async function run(req: ExtractRequest): Promise<void> {
  const started = performance.now()
  try {
    const bytes = new Uint8Array(req.data)
    const out: Extracted =
      req.kind === 'pdf'
        ? await extractPdf(getDocument as unknown as GetDocument, bytes)
        : extractNonPdf(req.kind, bytes)
    scope.postMessage({ type: 'extracted', id: req.id, ...out, ms: performance.now() - started })
  } catch (error) {
    scope.postMessage({
      type: 'extract-failed',
      id: req.id,
      reason: failureOf(error),
      message: error instanceof Error ? error.message : String(error),
      ms: performance.now() - started,
    })
  }
}

scope.addEventListener('message', (event) => {
  const req = event.data
  if (!isExtractRequest(req)) return // pdf.worker.mjs talks on this scope too
  chain = chain.then(() => run(req))
})
