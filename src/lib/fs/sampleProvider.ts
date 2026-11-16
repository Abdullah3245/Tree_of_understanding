// src/lib/fs/sampleProvider.ts — bundled virtual files that behave exactly like real ones: every getFile() returns a real File
// whose bytes are a real PDF / DOCX / PPTX / PNG / JPEG / Markdown document built on this computer from text in the JS bundle.
import { MIME_BY_EXT, comparePaths, joinPath, splitPath, toWorkspaceFile } from '@/lib/model/paths'
import {
  INBOX_DIR,
  type FilePath,
  type TouIndex,
  type WorkspaceFile,
  type WorkspaceId,
  type WorkspaceLocal,
} from '@/lib/model/types'
import {
  buildDocx,
  buildJpeg,
  buildMarkdown,
  buildPdf,
  buildPng,
  buildPptx,
  type SampleContent,
} from '@/lib/sample/builders'
import { FsError, type FileSystemProvider } from '@/lib/fs/provider'

export interface SampleDoc {
  path: FilePath // the extension picks the builder: pdf | docx | pptx | md | txt | png | jpg
  daysAgo: number // modified = anchor − daysAgo days − minutes
  minutes?: number
  content?: SampleContent // required for pdf/docx/pptx/md/txt
  seed?: number // png layout seed
}
export interface SampleDataset {
  id: Extract<WorkspaceId, 'sample' | 'scale'>
  name: string
  docs: SampleDoc[]
  /** Local state of a first run (recently opened files). */
  initialLocal?(anchor: number): WorkspaceLocal
  /** Starter maps + links. Links to paths that are not in `files` are left out. */
  buildIndex(files: readonly WorkspaceFile[], workspaceName?: string): TouIndex
}
/** Imported files of a sample workspace survive reloads in the `blobs` IndexedDB store. */
export interface ImportStore {
  list(): Promise<Array<{ path: FilePath; blob: Blob; modified: number }>>
  put(record: { path: FilePath; blob: Blob; modified: number }): Promise<void>
}

export function buildSampleBytes(doc: SampleDoc): Uint8Array {
  const { ext } = splitPath(doc.path)
  const content = doc.content ?? { title: splitPath(doc.path).base, sections: [] }
  switch (ext) {
    case 'pdf':
      return buildPdf(content)
    case 'docx':
      return buildDocx(content)
    case 'pptx':
      return buildPptx(content)
    case 'png':
      return buildPng(doc.seed ?? doc.path.length)
    case 'jpg':
    case 'jpeg':
      return buildJpeg(doc.path)
    default:
      return buildMarkdown(content)
  }
}

export function createSampleProvider(
  dataset: SampleDataset,
  options: { anchor: number; imports: ImportStore },
): FileSystemProvider {
  const docs = new Map(dataset.docs.map((d) => [d.path, d]))
  const bytes = new Map<FilePath, Uint8Array>() // built lazily, kept for the session
  const imported = new Map<FilePath, { blob: Blob; modified: number }>()
  let importsLoaded = false
  const modifiedOf = (d: SampleDoc) => options.anchor - d.daysAgo * 86_400_000 - (d.minutes ?? 0) * 60_000
  const bytesOf = (d: SampleDoc) => {
    let b = bytes.get(d.path)
    if (!b) bytes.set(d.path, (b = buildSampleBytes(d)))
    return b
  }
  async function loadImports() {
    if (importsLoaded) return
    for (const r of await options.imports.list()) imported.set(r.path, { blob: r.blob, modified: r.modified })
    importsLoaded = true
  }
  const toFile = (path: FilePath, parts: BlobPart[], modified: number) => {
    const { name, ext } = splitPath(path)
    return new File(parts, name, {
      type: MIME_BY_EXT[ext] ?? 'application/octet-stream',
      lastModified: modified,
    })
  }

  return {
    source: { id: dataset.id, kind: 'sample', name: dataset.name },
    capabilities: { writeIndex: false, watch: false },
    queryPermission: async () => 'granted',
    requestPermission: async () => 'granted',
    async scan(opts) {
      const started = performance.now()
      await loadImports()
      const files: WorkspaceFile[] = []
      for (const d of dataset.docs) {
        if (opts?.signal?.aborted) throw new DOMException('Scan aborted', 'AbortError')
        files.push(toWorkspaceFile(d.path, bytesOf(d).length, modifiedOf(d)))
      }
      for (const [path, r] of imported) files.push(toWorkspaceFile(path, r.blob.size, r.modified))
      files.sort((a, b) => comparePaths(a.path, b.path))
      opts?.onProgress?.(files.length)
      return {
        files,
        scannedAt: Date.now(),
        durationMs: Math.round(performance.now() - started),
        truncated: false,
      }
    },
    async getFile(path) {
      const doc = docs.get(path)
      if (doc) return toFile(path, [bytesOf(doc) as BlobPart], modifiedOf(doc))
      await loadImports()
      const r = imported.get(path)
      if (!r) throw new FsError('not-found', `No such sample file: ${path}`)
      return toFile(path, [r.blob], r.modified)
    },
    async stat(path) {
      const doc = docs.get(path)
      if (doc) return toWorkspaceFile(path, bytesOf(doc).length, modifiedOf(doc))
      await loadImports()
      const r = imported.get(path)
      return r ? toWorkspaceFile(path, r.blob.size, r.modified) : null
    },
    readIndex: async () => null, // the sample index lives only in IndexedDB
    statIndex: async () => null,
    writeIndex: async () => {
      throw new FsError('unsupported', 'The sample workspace has no folder to write to.')
    },
    backupIndex: async () => {
      throw new FsError('unsupported', 'The sample workspace has no folder to write to.')
    },
    async importFile(file, dir = INBOX_DIR) {
      await loadImports()
      const { base, ext } = splitPath(file.name)
      for (let n = 1; n < 1000; n++) {
        const path = joinPath(dir, n === 1 ? file.name : `${base} (${n})${ext ? '.' + ext : ''}`)
        const existing = imported.get(path)
        if (existing && existing.blob.size === file.size && existing.modified === file.lastModified)
          return toWorkspaceFile(path, file.size, existing.modified)
        if (existing || docs.has(path)) continue
        const record = { path, blob: file.slice(0, file.size, file.type), modified: file.lastModified }
        imported.set(path, record)
        await options.imports.put(record)
        return toWorkspaceFile(path, file.size, file.lastModified)
      }
      throw new FsError('unknown', `Too many files named ${file.name}`)
    },
    resolveHandle: async () => null,
    watch: () => () => undefined,
    dispose() {
      bytes.clear()
    },
  }
}
