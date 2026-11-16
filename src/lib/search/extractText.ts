// src/lib/search/extractText.ts — file bytes → plain text, for every kind except PDF (see pdfText.ts). Pure and DOM-free:
// runs in the extract worker and in Vitest. Pages and slides are separated by a form feed ('\f'), paragraphs by '\n'.
import { extractOfficeText } from '@/lib/fs/officeText'
import { splitPath } from '@/lib/model/paths'
import type { FileKind } from '@/lib/model/types'

/** Bump when the text produced for the same bytes changes: cached texts and saved indexes are then rebuilt. */
export const EXTRACTOR_VERSION = 1
export const MAX_TEXT_CHARS = 200_000 // per file, about 80 pages; the rest is not indexed
export const MAX_BINARY_BYTES = 64 * 1024 * 1024 // PDF / DOCX / PPTX larger than this are indexed by name only
export const MAX_PLAIN_BYTES = 2 * 1024 * 1024 // only the first 2 MB of a text file are read
export const MAX_PDF_PAGES = 400

export type ExtractKind = 'pdf' | 'docx' | 'pptx' | 'markdown' | 'text'
/** Extensions of kind 'other' that are plain text. */
export const PLAIN_TEXT_EXTS: ReadonlySet<string> = new Set(
  'csv tsv tex bib rst org log json yaml yml xml html htm py java c h cpp cs js ts jsx tsx css sql r m'.split(
    ' ',
  ),
)
/** Which extractor reads this file, or null when it has no text (images, archives, …). */
export function extractKindOf(file: { kind: FileKind; ext: string }): ExtractKind | null {
  if (file.kind === 'pdf' || file.kind === 'docx' || file.kind === 'pptx' || file.kind === 'markdown')
    return file.kind
  if (file.kind === 'text' || PLAIN_TEXT_EXTS.has(file.ext)) return 'text'
  return null
}
export const extractKindOfPath = (path: string, kind: FileKind) =>
  extractKindOf({ kind, ext: splitPath(path).ext })

/** Normalises whitespace (keeps '\n' and '\f'), drops control characters, cuts at MAX_TEXT_CHARS on a word boundary. */
export function cleanText(text: string, maxChars = MAX_TEXT_CHARS): { text: string; truncated: boolean } {
  let out = text
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000e-\u001f\u007f\u00ad\u200b-\u200d\ufeff]/g, '')
    .replace(/[^\S\n\f]+/g, ' ')
    .replace(/ ?([\n\f]) ?/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  const truncated = out.length > maxChars
  if (truncated) {
    const cut = out.lastIndexOf(' ', maxChars)
    out = out.slice(0, cut > maxChars * 0.9 ? cut : maxChars)
  }
  return { text: out, truncated }
}

/** Markdown → readable text: syntax removed, words kept. */
export function stripMarkdown(source: string): string {
  return source
    .replace(/^---\n[\s\S]*?\n---\n/, '') // front matter
    .replace(/```[^\n]*\n([\s\S]*?)```/g, '$1') // fenced code: keep the code
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1') // images → alt text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // links → their text
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1')
    .replace(/<\/?[a-zA-Z][^>]*>/g, ' ') // inline HTML
    .replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, '') // headings
    .replace(/^[ \t]{0,3}>[ \t]?/gm, '') // quotes
    .replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/gm, '') // list markers, task boxes
    .replace(/^[ \t]*(?:[-*_][ \t]*){3,}$/gm, '') // rules
    .replace(/^\|?[ \t]*:?-{3,}:?[ \t]*(?:\|[ \t]*:?-{3,}:?[ \t]*)*\|?$/gm, '') // table rules
    .replace(/\|/g, ' ')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(^|[^\p{L}\p{N}*_])[*_]([^*_\n]+)[*_](?=[^\p{L}\p{N}*_]|$)/gu, '$1$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
}

export interface Extracted {
  text: string
  pages: number // pages or slides; 1 for everything else
  truncated: boolean
}
/** Everything but PDF. Throws when a DOCX / PPTX is not a readable zip. */
export function extractNonPdf(kind: Exclude<ExtractKind, 'pdf'>, bytes: Uint8Array): Extracted {
  if (kind === 'docx') {
    const sections = extractOfficeText(bytes, 'docx')
    return { ...cleanText(sections.flatMap((s) => s.paragraphs).join('\n')), pages: 1 }
  }
  if (kind === 'pptx') {
    const slides = extractOfficeText(bytes, 'pptx')
    const text = slides.map((s) => [s.heading ?? '', ...s.paragraphs].filter(Boolean).join('\n')).join('\f')
    return { ...cleanText(text), pages: Math.max(1, slides.length) }
  }
  const raw = new TextDecoder('utf-8').decode(bytes)
  return { ...cleanText(kind === 'markdown' ? stripMarkdown(raw) : raw), pages: 1 }
}
