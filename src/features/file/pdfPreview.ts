// src/features/file/pdfPreview.ts — main-thread client of preview.worker.ts. One lazily created worker for the whole
// session; every request has a timeout so a hostile or broken PDF can never leave the preview spinning.
export const PDF_PREVIEW_TIMEOUT_MS = 15_000

interface Done {
  type: 'tou-preview-done'
  id: number
  ok: boolean
  text: string
}
type Pending = {
  resolve(text: string): void
  reject(error: Error): void
  timer: ReturnType<typeof setTimeout>
}

let worker: Worker | null = null
let nextId = 1
const pending = new Map<number, Pending>()

function isDone(v: unknown): v is Done {
  return typeof v === 'object' && v !== null && (v as { type?: unknown }).type === 'tou-preview-done'
}

function failAll(message: string) {
  for (const p of pending.values()) {
    clearTimeout(p.timer)
    p.reject(new Error(message))
  }
  pending.clear()
}

function getWorker(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('./preview.worker.ts', import.meta.url), { type: 'module' })
  worker.addEventListener('message', (event: MessageEvent<unknown>) => {
    const res = event.data
    if (!isDone(res)) return // pdf.js posts its own handshake through this channel
    const entry = pending.get(res.id)
    if (!entry) return
    pending.delete(res.id)
    clearTimeout(entry.timer)
    if (res.ok) entry.resolve(res.text)
    else entry.reject(new Error(res.text))
  })
  worker.addEventListener('error', () => {
    failAll('The preview reader stopped.')
    worker?.terminate()
    worker = null
  })
  return worker
}

/** Plain text of the first pages of a PDF (paragraphs separated by '\n'). Rejects when it cannot be read. */
export function extractPdfPreview(bytes: ArrayBuffer): Promise<string> {
  if (typeof Worker === 'undefined') return Promise.reject(new Error('Workers are not available.'))
  const id = nextId++
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error('The preview took too long.'))
    }, PDF_PREVIEW_TIMEOUT_MS)
    pending.set(id, { resolve, reject, timer })
    getWorker().postMessage({ type: 'tou-preview', id, data: bytes }, [bytes])
  })
}
