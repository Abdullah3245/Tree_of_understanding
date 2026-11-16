// e2e/jimmy.spec.ts — the user flow of user-flow.pdf on a REAL folder (OPFS, see support/opfs.ts), asserting what is
// on disk: R3 (open a folder, reopen without Reconnect) and R4 (one file, many concepts, never a copy).
// Order fixed by PLAN D23: link → disk identical → rename in OPFS → rename followed → ⌘Z (2 links on the new name)
// → ⇧⌘Z (3) → reload → 3 links and no Reconnect banner. Then flow step 6 (find material quickly).
import type { Page } from '@playwright/test'
import { COURSE, NOTE } from './support/data'
import { brightIds, fileButton, gotoApp, openFolderWorkspace } from './support/app'
import { expect, test } from './support/fixtures'
import { listOpfs, readOpfsText, renameInOpfs, type OpfsEntry } from './support/opfs'

const DIR = 'School'
const TOU = 'tree-of-understanding.tou'
const RENAMED = 'BFS & shortest paths (final).pdf'
const RENAMED_PATH = NOTE.path.replace(NOTE.name, RENAMED)

/** Concept ids linked to `path` in the .tou ON DISK (null while the file or the record does not exist). */
async function touLinks(page: Page, path: string): Promise<string[] | null> {
  const text = await readOpfsText(page, TOU, DIR)
  if (!text) return null
  const index = JSON.parse(text) as { files?: Record<string, { links?: Array<{ conceptId: string }> }> }
  const record = index.files?.[path]
  return record ? (record.links ?? []).map((l) => l.conceptId).sort() : null
}
const withoutTou = (entries: OpfsEntry[]) => entries.filter((e) => !e.path.endsWith('.tou'))

test.describe.configure({ mode: 'serial' })

test('Jimmy: focus, read, link to Dijkstra, survive a rename, undo, redo and a reload', async ({ page }) => {
  test.setTimeout(120_000)

  // 1 open the folder; the original files before anything happens
  await openFolderWorkspace(page, DIR)
  const before = withoutTou(await listOpfs(page, DIR))
  expect(before).toHaveLength(COURSE.files)
  await expect.poll(() => readOpfsText(page, TOU, DIR), { timeout: 10_000 }).not.toBeNull()

  // 2 open the Algorithms map
  await gotoApp(page, '/map/m_algorithms')
  await expect(page.getByRole('heading', { name: 'Algorithms', exact: true }).first()).toBeVisible()
  await expect(page.locator('[data-concept-id]')).toHaveCount(COURSE.maps.m_algorithms.concepts)

  // 3 focus BFS: BFS and its neighbours stay bright, the other five fade
  await page.getByRole('button', { name: 'Focus BFS' }).click()
  await expect(page).toHaveURL(/concept=c_bfs/)
  // the URL changes before the router's render commits the fade: wait for the committed DOM, not the URL
  // (the < 100 ms budget for that commit is R6, asserted in map.spec.ts)
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.querySelectorAll<SVGGElement>('[data-concept-id][data-dimmed="false"]')]
          .map((n) => n.dataset.conceptName!)
          .sort(),
      ),
    )
    .toEqual([...COURSE.bfsBright[1]].sort())
  await expect(page.locator('[data-concept-id][data-dimmed="true"]')).toHaveCount(5)
  for (const name of COURSE.bfsFiles)
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible()

  // 4 read the note: the preview shows its extracted text
  await fileButton(page, NOTE.name).click()
  await expect(page.getByText(NOTE.phrase).first()).toBeVisible({ timeout: 10_000 })

  // 5 connect another idea
  await page.getByRole('button', { name: 'Link to another concept' }).click()
  await expect(page.getByRole('heading', { name: 'Choose a concept' })).toBeVisible()
  await page.getByRole('button', { name: 'Link file to Dijkstra' }).click()
  const dialog = page.getByRole('dialog', { name: 'Link to Dijkstra' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('radio', { name: 'related to' })).toBeChecked()
  await dialog.getByRole('button', { name: 'Create connection' }).click()
  await expect(page.getByText('Linked to Dijkstra · one file, 3 concepts')).toBeVisible()

  // 6 the .tou on disk has 3 links on the note; every original file is byte-for-byte the same, nothing was copied
  await expect
    .poll(() => touLinks(page, NOTE.path), { timeout: 10_000 })
    .toEqual(['c_bfs', 'c_dijkstra', 'c_shortest'].sort())
  expect(withoutTou(await listOpfs(page, DIR))).toEqual(before)
  await gotoApp(page, '/map/m_algorithms?concept=c_dijkstra')
  await expect(page.getByText(NOTE.name, { exact: true }).first()).toBeVisible()

  // 7 rename the note outside the app → the app follows it (same bytes, same modified date)
  await renameInOpfs(page, NOTE.path, RENAMED, DIR)
  await expect
    .poll(
      async () => {
        await page.evaluate(() => window.dispatchEvent(new Event('focus'))) // what returning to the window does
        return touLinks(page, RENAMED_PATH)
      },
      { timeout: 10_000, intervals: [500, 1000] },
    )
    .toHaveLength(3)
  expect(await touLinks(page, NOTE.path)).toBeNull()
  await expect(page.getByText(RENAMED, { exact: true }).first()).toBeVisible({ timeout: 6_000 })

  // 8 ⌘Z removes the Dijkstra link from the renamed file: 2 links, disk otherwise untouched
  await page.locator('body').click({ position: { x: 5, y: 400 } })
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => touLinks(page, RENAMED_PATH), { timeout: 10_000 }).toHaveLength(2)
  const afterRename = withoutTou(await listOpfs(page, DIR))
  const renamed = afterRename.find((e) => e.path === RENAMED_PATH)
  const original = before.find((e) => e.path === NOTE.path)!
  expect(renamed).toEqual({ ...original, path: RENAMED_PATH })
  expect(afterRename.filter((e) => e.path !== RENAMED_PATH)).toEqual(
    before.filter((e) => e.path !== NOTE.path),
  )

  // 9 ⇧⌘Z puts it back: 3 links
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect.poll(() => touLinks(page, RENAMED_PATH), { timeout: 10_000 }).toHaveLength(3)

  // 10 reload: the folder reopens without a Reconnect banner and still has 3 links on the renamed file
  await page.reload()
  await page.waitForFunction(() => document.documentElement.dataset.appReady === 'true')
  await expect(page.getByRole('button', { name: /Reconnect/ })).toHaveCount(0)
  expect(await touLinks(page, RENAMED_PATH)).toHaveLength(3)
  await gotoApp(page, '/map/m_algorithms?concept=c_dijkstra')
  await expect(page.getByText(RENAMED, { exact: true }).first()).toBeVisible()
  expect(await brightIds(page)).toContain('c_dijkstra')
})

test('Jimmy: find material quickly (flow step 6)', async ({ page }) => {
  await openFolderWorkspace(page, DIR)
  await gotoApp(page, '/')
  await page.keyboard.press('ControlOrMeta+k')
  const field = page.getByRole('combobox', { name: 'Search concepts and files' })
  await expect(field).toBeFocused()
  await field.fill('priority queue')
  // the palette lists files best match first: Lecture 9 is among the first three file options
  const fileOptions = async () =>
    (await page.getByRole('option').allTextContents()).filter((t) => /\.(pdf|md|docx|pptx|png|jpg)/.test(t))
  await expect
    .poll(async () => (await fileOptions()).slice(0, 3).join('\n'), { timeout: 20_000 }) // text is extracted first
    .toContain('Lecture 9 — Dijkstra.pdf')
  await page.keyboard.press('Escape')

  await gotoApp(page, '/library/all')
  const search = page.getByRole('searchbox', { name: 'Search files' })
  await search.fill('type:pdf concept:BFS')
  await expect(page.getByText('3 files', { exact: true }).first()).toBeVisible()

  await gotoApp(page, '/map/m_algorithms')
  await page.getByRole('button', { name: 'Cluster concepts' }).click()
  await expect(page.locator('[data-cluster-unit]').first()).toBeVisible()
})
