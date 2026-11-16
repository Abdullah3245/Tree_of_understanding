// src/features/concept/pickFiles.ts — "Add file" without an upload dialog: the system file picker, then the same
// relationship popover a drop opens. A picked file that already lives in the workspace (same name, size and modified
// time as exactly one scanned file) is linked in place; anything else is copied once into Inbox/ on confirm.
import type { PendingFile } from '@/lib/fs/drop'
import { useAppStore } from '@/lib/store'

export const PICK_ACCEPT = '.pdf,.md,.markdown,.txt,.docx,.pptx,.png,.jpg,.jpeg,.gif,.webp'

/** Opens the system picker. Call it synchronously inside a click handler (browsers require a user gesture). */
export function pickFiles(accept = PICK_ACCEPT): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.accept = accept
    input.style.display = 'none'
    const done = (files: File[]) => {
      input.remove()
      resolve(files)
    }
    input.addEventListener('change', () => done(Array.from(input.files ?? [])), { once: true })
    input.addEventListener('cancel', () => done([]), { once: true })
    document.body.append(input)
    input.click()
  })
}

/** Inside (link in place) or outside (import on confirm), matched by the R4 fingerprint. */
export function pendingFromFiles(files: readonly File[]): PendingFile[] {
  const scan = [...useAppStore.getState().scan.byPath.values()]
  return files.map((file) => {
    const hits = scan.filter(
      (w) => w.name === file.name && w.size === file.size && w.modified === file.lastModified,
    )
    return hits.length === 1 ? { status: 'inside', path: hits[0]!.path } : { status: 'outside', file }
  })
}

/** Bottom-centre of an element in client pixels: where a popover opened by a button points. */
export function anchorBelow(el: Element): { x: number; y: number } {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.bottom }
}
