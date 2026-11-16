// src/lib/fs/open.ts — "Open" = show the file's contents in a new browser tab (R3), safely.
// Every kind opens as a small read-only page titled with the file's name, so a student with several files open can
// tell the tabs apart. The page has no scripts and no network (its own CSP on top of the app's inherited one): PDFs
// and images are shown from a blob: URL of the file's bytes, text is escaped into the page, Office files are
// converted to text, and kinds the browser cannot show say so (nothing is ever downloaded or copied).
import { formatBytes, formatDate } from '@/lib/format'
import { MIME_BY_EXT } from '@/lib/model/paths'
import type { WorkspaceFile } from '@/lib/model/types'
import { extractOfficeText, type TextSection } from '@/lib/fs/officeText'

export type OpenResult = 'opened' | 'blocked'
const NATIVE_IMAGE = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp'])
/** Plain-text formats outside the md/txt kinds: shown as their source text (escaped), never run. */
const TEXT_EXT = new Set(
  'csv tsv json jsonl xml html htm css scss js mjs cjs jsx ts tsx py ipynb java kt c h cpp hpp cs go rs rb php swift r m sql sh bash zsh ps1 yml yaml toml ini cfg conf log tex bib rtf srt vtt'.split(
    ' ',
  ),
)
const MONO_EXT = new Set([...TEXT_EXT].filter((e) => e !== 'rtf' && e !== 'srt' && e !== 'vtt'))
const REVOKE_AFTER_MS = 10 * 60_000
const MAX_TEXT_CHARS = 2_000_000 // ~2 MB of text renders instantly; beyond that the page says it was cut
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** The type a file's own bytes are served with inside the viewer page, or null when they are not shown directly.
 *  Never returns text/html or image/svg+xml: those would run scripts in this app's origin. */
export function nativeMime(entry: WorkspaceFile): string | null {
  if (entry.kind === 'pdf') return 'application/pdf'
  if (entry.kind === 'image' && NATIVE_IMAGE.has(entry.ext))
    return MIME_BY_EXT[entry.ext] ?? `image/${entry.ext}`
  if (entry.kind === 'markdown' || entry.kind === 'text' || TEXT_EXT.has(entry.ext))
    return 'text/plain;charset=utf-8'
  return null
}

type Layout = 'page' | 'full'
/** Self-contained read-only page. No scripts, no network (CSP), system fonts, palette colours. */
export function buildViewerHtml(entry: WorkspaceFile, body: string, layout: Layout = 'page'): string {
  const meta = `${esc(entry.path)} · ${formatBytes(entry.size)} · modified ${esc(formatDate(entry.modified))}`
  const csp = "default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; frame-src blob:"
  const head = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(entry.name)}</title><style>`
  if (layout === 'full')
    return `${head}html,body{margin:0;height:100%;background:#525659}iframe{display:block;border:0;width:100%;height:100%}</style></head><body>${body}</body></html>`
  return `${head}
body{margin:0;background:#F4FCFB;color:#243C4C;font:17px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
header{padding:28px 32px 20px;border-bottom:1px solid #ACBCBF;background:#fff}h1{margin:0 0 4px;font-size:26px;overflow-wrap:anywhere}header p{margin:0;color:#4d6877;font-size:14px;overflow-wrap:anywhere}
main{max-width:780px;margin:0 auto;padding:28px 32px 80px}main.wide{max-width:none}section{background:#fff;border:1px solid #d5dfe1;border-radius:12px;padding:20px 28px;margin:0 0 18px}
h2{font-size:20px;margin:0 0 10px}p{margin:0 0 12px}small{color:#4d6877}
figure{margin:0;text-align:center}figure img{max-width:100%;height:auto;background:#fff;border:1px solid #d5dfe1;border-radius:8px}
pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}pre.mono{font:14px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;tab-size:4}
</style></head><body><header><h1>${esc(entry.name)}</h1><p>${meta} · read-only view made on this computer</p></header><main${layout === 'page' && entry.kind === 'image' ? ' class="wide"' : ''}>${body}</main></body></html>`
}
export function sectionsToHtml(sections: TextSection[], slides: boolean): string {
  if (!sections.some((s) => s.heading || s.paragraphs.length))
    return '<section><p>This file has no readable text.</p></section>'
  return sections
    .map(
      (s, i) =>
        `<section>${slides ? `<small>Slide ${i + 1}</small>` : ''}${s.heading ? `<h2>${esc(s.heading)}</h2>` : ''}${s.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}</section>`,
    )
    .join('')
}

/** The page to open for a file. `urlFor` turns the file's re-typed bytes into a blob: URL (PDF and images only). */
export async function buildOpenBlob(
  file: File,
  entry: WorkspaceFile,
  urlFor: (blob: Blob) => string = (b) => URL.createObjectURL(b),
): Promise<Blob> {
  const page = (body: string, layout: Layout = 'page') =>
    new Blob([buildViewerHtml(entry, body, layout)], { type: 'text/html;charset=utf-8' })
  const mime = nativeMime(entry)
  if (entry.kind === 'pdf') {
    const src = urlFor(new Blob([file], { type: 'application/pdf' }))
    return page(`<iframe src="${esc(src)}" title="${esc(entry.name)}"></iframe>`, 'full')
  }
  if (mime?.startsWith('image/')) {
    const src = urlFor(new Blob([file], { type: mime }))
    return page(`<figure><img alt="${esc(entry.name)}" src="${esc(src)}"></figure>`)
  }
  if (mime) {
    const text = await file.text()
    const cut = text.length > MAX_TEXT_CHARS
    const mono = MONO_EXT.has(entry.ext) ? ' class="mono"' : ''
    return page(
      `<section><pre${mono}>${esc(cut ? text.slice(0, MAX_TEXT_CHARS) : text)}</pre></section>` +
        (cut ? '<p><small>Only the first part of this file is shown here.</small></p>' : ''),
    )
  }
  if (entry.kind === 'docx' || entry.kind === 'pptx') {
    try {
      return page(
        sectionsToHtml(
          extractOfficeText(new Uint8Array(await file.arrayBuffer()), entry.kind),
          entry.kind === 'pptx',
        ),
      )
    } catch {
      return page(
        '<section><p>This file could not be read. It may be damaged or password-protected.</p></section>',
      )
    }
  }
  if (entry.ext === 'svg') {
    const bytes = new Uint8Array(await file.arrayBuffer())
    let bin = ''
    for (const b of bytes) bin += String.fromCharCode(b)
    // a data: image never runs the SVG's scripts
    return page(
      `<figure><img alt="${esc(entry.name)}" src="data:image/svg+xml;base64,${btoa(bin)}"></figure>`,
    )
  }
  return page(
    `<section><h2>This kind of file can’t be shown in the browser.</h2><p>It is still in your folder, unchanged. Open it from there with the app you normally use: <strong>${esc(entry.path)}</strong></p></section>`,
  )
}

/** Call from a click handler. `file` must already be loaded or load within ~1 s (transient activation lasts 5 s in Chrome). */
export async function openFileInNewTab(file: File, entry: WorkspaceFile): Promise<OpenResult> {
  const urls: string[] = []
  const blob = await buildOpenBlob(file, entry, (b) => {
    const u = URL.createObjectURL(b)
    urls.push(u)
    return u
  })
  const url = URL.createObjectURL(blob)
  urls.push(url)
  setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), REVOKE_AFTER_MS)
  const tab = window.open(url, '_blank')
  if (!tab) return 'blocked'
  tab.opener = null
  return 'opened'
}
