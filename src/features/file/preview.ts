// src/features/file/preview.ts — what the file panel shows in its Preview card: the real contents of the file.
// Text comes from the search cache when it is fresh (no second read), otherwise from the file itself through
// workspace.getFile (which refuses private files in Demo mode). PDFs are read in a worker; images become a blob: URL.
import { useEffect, useState } from 'react'
import { workspace } from '@/lib/persist'
import { cache } from '@/lib/persist/db'
import type { FileEntry, FilePath, WorkspaceId } from '@/lib/model/types'
import { extractKindOf, extractNonPdf, MAX_BINARY_BYTES, MAX_PLAIN_BYTES } from '@/lib/search/extractText'
import { useAppStore } from '@/lib/store'
import { extractPdfPreview } from './pdfPreview'
import { reflowLines } from './pdfPreviewCore'

export const PREVIEW_CHARS = 700
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp'])

export type PreviewState =
  | { status: 'loading' }
  | { status: 'text'; text: string }
  | { status: 'image'; url: string }
  | { status: 'empty' } // readable, but there is no text in it (a scan, an empty note)
  | { status: 'unsupported' } // a kind the panel cannot show (archives, video, SVG …)
  | { status: 'too-large' }
  | { status: 'failed' }

export interface PreviewDeps {
  getFile(path: FilePath): Promise<File>
  cachedText(ws: WorkspaceId, entry: FileEntry): Promise<string | null>
  extractPdf(bytes: ArrayBuffer): Promise<string>
}

export const defaultPreviewDeps: PreviewDeps = {
  getFile: (path) => workspace.getFile(path),
  async cachedText(ws, entry) {
    try {
      const rec = await cache.getText(ws, entry.path)
      if (!rec || rec.status || rec.size !== entry.size || rec.modified !== entry.modified) return null
      return rec.text
    } catch {
      return null // IndexedDB unavailable: read the file instead
    }
  },
  extractPdf: extractPdfPreview,
}

type Entry = Pick<FileEntry, 'path' | 'kind' | 'ext' | 'size' | 'modified' | 'missing' | 'blurPreview'>

/** Loads the preview text of a file (without the image case). Exported for tests. */
export async function loadPreviewText(
  entry: Entry,
  ws: WorkspaceId,
  deps: PreviewDeps,
): Promise<Exclude<PreviewState, { status: 'loading' } | { status: 'image' }>> {
  const kind = extractKindOf(entry)
  if (!kind) return { status: 'unsupported' }
  const raw = await deps.cachedText(ws, entry as FileEntry)
  // Search extraction keeps a PDF's hard line wraps; rebuild its paragraphs the way the preview reader does.
  const cached = raw !== null && kind === 'pdf' ? reflowLines(raw.split('\n')) : raw
  if (cached !== null) return cached.trim() ? { status: 'text', text: cached } : { status: 'empty' }
  if (kind !== 'markdown' && kind !== 'text' && entry.size > MAX_BINARY_BYTES) return { status: 'too-large' }
  const file = await deps.getFile(entry.path)
  let text: string
  if (kind === 'pdf') {
    text = await deps.extractPdf(await file.arrayBuffer())
  } else {
    const blob = kind === 'markdown' || kind === 'text' ? file.slice(0, MAX_PLAIN_BYTES) : file
    text = extractNonPdf(kind, new Uint8Array(await blob.arrayBuffer())).text
  }
  return text.trim() ? { status: 'text', text } : { status: 'empty' }
}

/**
 * Preview of one file. Re-reads when the file changes on disk (size / modified) or when Demo mode starts blurring it
 * (a blurred note never loads its image; its text is redacted by the panel before it reaches the DOM).
 */
export function useFilePreview(
  entry: Entry | undefined,
  deps: PreviewDeps = defaultPreviewDeps,
): PreviewState {
  const ws = useAppStore((s) => s.source.id)
  // Results are stored with the key they were loaded for, so a different file reads as 'loading' without a reset.
  const [result, setResult] = useState<{ key: string; state: PreviewState } | null>(null)
  const path = entry?.path
  const size = entry?.size
  const modified = entry?.modified
  const missing = entry?.missing
  const blur = entry?.blurPreview
  const isImage = !!entry && (entry.kind === 'image' || IMAGE_EXTS.has(entry.ext)) && entry.ext !== 'svg'

  const key = `${ws}|${path}|${size}|${modified}|${blur ? 1 : 0}`

  useEffect(() => {
    if (!entry || missing) return
    let alive = true
    let url: string | null = null
    const run = async (): Promise<PreviewState> => {
      if (isImage) {
        if (blur) return { status: 'empty' }
        const file = await deps.getFile(entry.path)
        url = URL.createObjectURL(file)
        return { status: 'image', url }
      }
      return loadPreviewText(entry, ws, deps)
    }
    run().then(
      (next) => {
        if (alive) setResult({ key, state: next })
        else if (url) URL.revokeObjectURL(url)
      },
      () => alive && setResult({ key, state: { status: 'failed' } }),
    )
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
    // entry is read through its primitive fields above; a new FileEntry object for the same file must not re-read it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, missing, isImage, deps])

  return result?.key === key ? result.state : { status: 'loading' }
}

export interface PreviewBlock {
  kind: 'title' | 'heading' | 'paragraph'
  text: string
}
const looksLikeHeading = (line: string) => line.length <= 60 && !/[.,;:!?…)”"’]$/.test(line)

/**
 * The first `max` characters as blocks: the opening short line is the document's title, later short lines without
 * final punctuation are headings, everything else is a paragraph. The last paragraph is cut at a word and gets "…".
 */
export function previewBlocks(text: string, max = PREVIEW_CHARS): PreviewBlock[] {
  const lines = text
    .split(/[\n\f]+/)
    .map((l) => l.trim())
    .filter(Boolean)
  const out: PreviewBlock[] = []
  let used = 0
  for (const [i, line] of lines.entries()) {
    if (used >= max) break
    const heading = looksLikeHeading(line) && i < lines.length - 1
    if (heading) {
      // a heading with nothing after it inside the budget is dropped below
      out.push({ kind: i === 0 ? 'title' : 'heading', text: line })
      used += line.length
      continue
    }
    const room = max - used
    if (line.length <= room) {
      out.push({ kind: 'paragraph', text: line })
      used += line.length
    } else {
      const cut = line.lastIndexOf(' ', room)
      out.push({ kind: 'paragraph', text: `${line.slice(0, cut > room * 0.6 ? cut : room).trimEnd()}…` })
      used = max
    }
  }
  while (out.length && out[out.length - 1]!.kind !== 'paragraph') out.pop()
  return out
}
