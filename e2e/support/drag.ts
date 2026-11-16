// e2e/support/drag.ts — the three drags of R7 with real browser drag-and-drop (no synthetic DragEvent objects).
import type { Locator, Page } from '@playwright/test'

async function centre(locator: Locator): Promise<{ x: number; y: number }> {
  await locator.scrollIntoViewIfNeeded()
  const box = await locator.boundingBox()
  if (!box) throw new Error(`No bounding box for ${locator}`)
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) }
}

/**
 * Internal HTML5 drag driven by the mouse: Chrome starts a native drag (dragstart → dragenter → dragover → drop),
 * so the DataTransfer set by the app in `dragstart` is the one read in `drop`.
 * `whileHovering` runs while the pointer rests on the target, before the drop: assert the highlight there.
 */
export async function dragOnto(
  page: Page,
  source: Locator,
  target: Locator,
  whileHovering?: () => Promise<void>,
): Promise<void> {
  const from = await centre(source)
  const to = await centre(target)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 6, from.y + 6, { steps: 3 }) // pass Chrome's drag threshold → dragstart
  await page.mouse.move(to.x, to.y, { steps: 10 }) // dragenter + dragover on the way and on the target
  await page.mouse.move(to.x + 1, to.y + 1) // one more dragover so hover state is settled
  await whileHovering?.()
  await page.mouse.up() // drop
}

/**
 * A file dragged in from Finder / File Explorer: DevTools-protocol drag events that carry real file paths.
 * The page receives a DataTransfer with kind 'file' items, real File objects and real FileSystemFileHandles.
 * dragOperationsMask 1 = copy (an OS drag only offers "copy"; the app must answer with dropEffect 'copy').
 */
export async function dropOsFiles(
  page: Page,
  target: Locator,
  absolutePaths: string[],
  whileHovering?: () => Promise<void>,
): Promise<void> {
  const { x, y } = await centre(target)
  const cdp = await page.context().newCDPSession(page)
  const data = { items: [], files: absolutePaths, dragOperationsMask: 1 }
  try {
    await cdp.send('Input.dispatchDragEvent', { type: 'dragEnter', x, y, data })
    await cdp.send('Input.dispatchDragEvent', { type: 'dragOver', x, y, data })
    await whileHovering?.()
    await cdp.send('Input.dispatchDragEvent', { type: 'drop', x, y, data })
  } finally {
    await cdp.detach()
  }
}
