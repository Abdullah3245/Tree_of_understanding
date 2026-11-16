// e2e/persistence.spec.ts — R3/R4 edge cases on a REAL folder (OPFS, see support/opfs.ts) that the Jimmy flow does not
// reach: the permission prompt after a reload (OPFS is always granted, so the prompt is stubbed on the handle
// prototype), a link made a moment before a reload, a .tou broken outside the app, and an outside move next to a
// look-alike copy that was already in the folder.
import path from 'node:path'
import type { Page } from '@playwright/test'
import { NOTE } from './support/data'
import { fileButton, gotoApp, openFolderWorkspace, SAMPLE_DATA, waitForApp } from './support/app'
import { expect, test } from './support/fixtures'
import { storedLinks } from './support/idb'
import { listOpfs, readOpfsText, seedOpfsFromDisk, stubFolderPicker } from './support/opfs'

const DIR = 'School'
const TOU = 'tree-of-understanding.tou'

async function touLinks(page: Page, rel: string): Promise<string[] | null> {
  const text = await readOpfsText(page, TOU, DIR)
  if (!text) return null
  try {
    const index = JSON.parse(text) as { files?: Record<string, { links?: Array<{ conceptId: string }> }> }
    const record = index.files?.[rel]
    return record ? (record.links ?? []).map((l) => l.conceptId).sort() : null
  } catch {
    return null
  }
}
/** What returning to the window does: the app re-lists the folder and checks the .tou. */
const foreground = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')))

/** Every later load of this page sees "prompt" until the student answers Chrome's prompt with `answer`. */
async function stubPermission(page: Page, answer: 'granted' | 'denied'): Promise<void> {
  await page.addInitScript((reply) => {
    let state: PermissionState = 'prompt'
    const proto = FileSystemHandle.prototype as unknown as {
      queryPermission(): Promise<PermissionState>
      requestPermission(): Promise<PermissionState>
    }
    proto.queryPermission = async () => state
    proto.requestPermission = async () => (state = reply)
  }, answer)
}

async function linkNoteToDijkstra(page: Page): Promise<void> {
  await gotoApp(page, '/map/m_algorithms?concept=c_bfs')
  await fileButton(page, NOTE.name).click()
  await page.getByRole('button', { name: 'Link to another concept' }).click()
  await page.getByRole('button', { name: 'Link file to Dijkstra' }).click()
  await page
    .getByRole('dialog', { name: 'Link to Dijkstra' })
    .getByRole('button', { name: 'Create connection' })
    .click()
}

test('R3: after a reload without access, Reconnect + "Allow" restores the folder, its listing and its links', async ({
  page,
}) => {
  await openFolderWorkspace(page, DIR)
  await expect.poll(() => touLinks(page, NOTE.path), { timeout: 10_000 }).toEqual(['c_bfs', 'c_shortest'])
  await stubPermission(page, 'granted')
  await page.reload()
  await waitForApp(page)
  const banner = page.locator('[data-banner="needs-permission"]')
  await expect(banner).toContainText(`Reconnect ${DIR} to see changes on disk.`)
  // the last saved copy is on screen meanwhile
  await gotoApp(page, '/map/m_algorithms?concept=c_bfs')
  await expect(page.getByText(NOTE.name, { exact: true }).first()).toBeVisible()
  await banner.getByRole('button', { name: 'Reconnect' }).click()
  await expect(banner).toHaveCount(0)
  await expect(page.getByRole('contentinfo')).toContainText(`${DIR} · 83 files`)
  expect(await storedLinks(page, NOTE.path, 'folder')).toEqual(['c_bfs', 'c_shortest'])
})

test('R3: refusing access offers Try again and Choose folder again', async ({ page }) => {
  await openFolderWorkspace(page, DIR)
  await stubPermission(page, 'denied')
  await page.reload()
  await waitForApp(page)
  await page.locator('[data-banner="needs-permission"]').getByRole('button', { name: 'Reconnect' }).click()
  const denied = page.locator('[data-banner="denied"]')
  await expect(denied).toContainText(`Access to ${DIR} was not allowed.`)
  await expect(denied.getByRole('button', { name: 'Try again' })).toBeVisible()
  await expect(denied.getByRole('button', { name: 'Choose folder again' })).toBeVisible()
})

test('R4: a link made a moment before a reload is kept in the browser and reaches the .tou', async ({
  page,
}) => {
  await openFolderWorkspace(page, DIR)
  await expect.poll(() => touLinks(page, NOTE.path), { timeout: 10_000 }).toEqual(['c_bfs', 'c_shortest'])
  await linkNoteToDijkstra(page)
  await page.reload() // straight after "Create connection": no wait for any debounce
  await waitForApp(page)
  expect((await storedLinks(page, NOTE.path, 'folder')).sort()).toEqual(['c_bfs', 'c_dijkstra', 'c_shortest'])
  await expect
    .poll(() => touLinks(page, NOTE.path), { timeout: 10_000 })
    .toEqual(['c_bfs', 'c_dijkstra', 'c_shortest'])
  await gotoApp(page, '/map/m_algorithms?concept=c_dijkstra')
  await expect(page.getByText(NOTE.name, { exact: true }).first()).toBeVisible()
})

test('R4: a .tou broken outside the app is kept once as a backup and rewritten from the app’s copy', async ({
  page,
}) => {
  await openFolderWorkspace(page, DIR)
  await expect.poll(() => touLinks(page, NOTE.path), { timeout: 10_000 }).toEqual(['c_bfs', 'c_shortest'])
  await page.evaluate(
    async ({ dir, name }) => {
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(dir)
      const writable = await (await root.getFileHandle(name)).createWritable()
      await writable.write('{ not json')
      await writable.close()
    },
    { dir: DIR, name: TOU },
  )
  await expect
    .poll(
      async () => {
        await foreground(page)
        return touLinks(page, NOTE.path)
      },
      { timeout: 15_000, intervals: [500, 1000] },
    )
    .toEqual(['c_bfs', 'c_shortest'])
  await expect(page.getByText(/The index file could not be read\. It was kept as /).first()).toBeVisible()
  const backups = async () => (await listOpfs(page, DIR)).filter((e) => e.path.endsWith('.bak.tou'))
  expect(await backups()).toHaveLength(1)
  expect(await readOpfsText(page, (await backups())[0]!.path, DIR)).toBe('{ not json')
  // returning to the window and reloading find a good file: no more backups
  await foreground(page)
  await page.reload()
  await waitForApp(page)
  await foreground(page)
  await page.waitForTimeout(500)
  expect(await backups()).toHaveLength(1)
})

test('R4: a file moved outside the app keeps its links even when a look-alike copy was already there', async ({
  page,
}) => {
  const DUP = 'Algorithms/Notes/BFS_shortest_paths (1).pdf'
  const MOVED = 'Archive/week3.pdf'
  await stubFolderPicker(page, DIR)
  await gotoApp(page, '/')
  await seedOpfsFromDisk(page, path.join(SAMPLE_DATA, DIR), { dirName: DIR })
  // the note and a byte-identical copy written a moment apart: same size, modified dates within the 2 s tolerance
  await page.evaluate(
    async ({ dir, note, dup }) => {
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(dir)
      const notes = await (await root.getDirectoryHandle('Algorithms')).getDirectoryHandle('Notes')
      const bytes = await (await (await notes.getFileHandle(note)).getFile()).arrayBuffer()
      for (const name of [note, dup]) {
        const writable = await (await notes.getFileHandle(name, { create: true })).createWritable()
        await writable.write(bytes)
        await writable.close()
      }
    },
    { dir: DIR, note: NOTE.name, dup: DUP.split('/').at(-1)! },
  )
  await page
    .getByRole('button', { name: /^Open (a )?folder$/ })
    .first()
    .click()
  const choose = page.getByRole('dialog').getByRole('button', { name: 'Choose folder' })
  if (await choose.isVisible({ timeout: 3_000 }).catch(() => false)) await choose.click()
  await expect(page.getByRole('contentinfo')).toContainText(DIR, { timeout: 15_000 })
  await expect.poll(() => touLinks(page, NOTE.path), { timeout: 10_000 }).toEqual(['c_bfs', 'c_shortest'])

  // move the note into another folder under another name (bytes and modified date are kept, as in Finder)
  await page.evaluate(
    async ({ dir, note }) => {
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(dir)
      const notes = await (await root.getDirectoryHandle('Algorithms')).getDirectoryHandle('Notes')
      const archive = await root.getDirectoryHandle('Archive', { create: true })
      const handle = (await notes.getFileHandle(note)) as FileSystemFileHandle & {
        move(to: FileSystemDirectoryHandle, name: string): Promise<void>
      }
      await handle.move(archive, 'week3.pdf')
    },
    { dir: DIR, note: NOTE.name },
  )
  await expect
    .poll(
      async () => {
        await foreground(page)
        return touLinks(page, MOVED)
      },
      { timeout: 15_000, intervals: [500, 1000] },
    )
    .toEqual(['c_bfs', 'c_shortest'])
  expect(await touLinks(page, DUP)).toBeNull()
  expect(await touLinks(page, NOTE.path)).toBeNull()
  await expect(
    page.getByText('Followed a renamed file: week3.pdf keeps its connections.').first(),
  ).toBeVisible()
})
