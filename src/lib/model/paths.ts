// src/lib/model/paths.ts — pure path + kind helpers.
import type { FileKind, FilePath, WorkspaceFile } from '@/lib/model/types'

const KIND_BY_EXT: Record<string, FileKind> = {
  pdf: 'pdf',
  md: 'markdown',
  markdown: 'markdown',
  txt: 'text',
  docx: 'docx',
  pptx: 'pptx',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  svg: 'image',
}
export const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  md: 'text/markdown',
  markdown: 'text/markdown',
  txt: 'text/plain',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
}

/** Backslashes → '/', drop empty / '.' segments, reject '..', NFC. Returns '' for the root. */
export function normalizePath(input: string): FilePath {
  const parts = input
    .replace(/\\/g, '/')
    .split('/')
    .filter((s) => s !== '' && s !== '.')
  if (parts.includes('..')) throw new Error(`Path escapes the workspace: ${input}`)
  return parts.join('/').normalize('NFC')
}
export function joinPath(...segments: string[]): FilePath {
  return normalizePath(segments.join('/'))
}
export function splitPath(path: FilePath): { dir: string; name: string; base: string; ext: string } {
  const slash = path.lastIndexOf('/')
  const name = slash === -1 ? path : path.slice(slash + 1)
  const dot = name.lastIndexOf('.')
  const hasExt = dot > 0 && dot < name.length - 1
  return {
    dir: slash === -1 ? '' : path.slice(0, slash),
    name,
    base: hasExt ? name.slice(0, dot) : name,
    ext: hasExt ? name.slice(dot + 1).toLowerCase() : '',
  }
}
export function kindFromExt(ext: string): FileKind {
  return KIND_BY_EXT[ext.toLowerCase()] ?? 'other'
}
export function toWorkspaceFile(path: FilePath, size: number, modified: number): WorkspaceFile {
  const { name, ext } = splitPath(path)
  return { path, name, ext, kind: kindFromExt(ext), size, modified }
}
/** Deterministic order used for scan results and for the `files` keys of a saved .tou. */
export function comparePaths(a: string, b: string): number {
  const x = a.toLowerCase(),
    y = b.toLowerCase()
  return x < y ? -1 : x > y ? 1 : a < b ? -1 : a > b ? 1 : 0
}
