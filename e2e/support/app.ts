// e2e/support/app.ts — getting the app into a known state (plan 80 §4.2).
import path from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { SCALE } from './data'
import { seedOpfsFromDisk, stubFolderPicker } from './opfs'

export const ROOT = path.resolve(import.meta.dirname, '..', '..')
export const SAMPLE_DATA = path.join(ROOT, 'sample-data')
export const schoolPath = (rel: string) => path.join(SAMPLE_DATA, 'School', rel)

/** Navigates to a hash route and waits until the app is usable (`html[data-app-ready="true"]`, set by PerfProbe). */
export async function gotoApp(page: Page, hash = '/'): Promise<void> {
  await page.goto('./#' + hash)
  await waitForApp(page)
}

export async function waitForApp(page: Page): Promise<void> {
  await page.waitForFunction(() => document.documentElement.dataset.appReady === 'true', undefined, {
    timeout: 15_000,
  })
}

/**
 * Opens sample-data/<dataset> as a REAL folder workspace: the native picker is replaced by an OPFS directory (see
 * opfs.ts), the folder is copied there byte for byte, and the app's own "Open folder" button picks it.
 * School skips its .tou so the app writes a fresh one; Scale keeps the generated index (150 + 50 concepts).
 */
export async function openFolderWorkspace(page: Page, dataset: 'School' | 'Scale'): Promise<number> {
  await stubFolderPicker(page, dataset)
  await gotoApp(page, '/')
  const written = await seedOpfsFromDisk(page, path.join(SAMPLE_DATA, dataset), {
    dirName: dataset,
    include: dataset === 'Scale' ? () => true : undefined,
  })
  await page
    .getByRole('button', { name: /^Open (a )?folder$/ })
    .first()
    .click()
  // the app explains what opening a folder does, then "Choose folder" opens the (stubbed) picker
  const choose = page.getByRole('dialog').getByRole('button', { name: 'Choose folder' })
  if (await choose.isVisible({ timeout: 3_000 }).catch(() => false)) await choose.click()
  await expect(page.getByRole('contentinfo')).toContainText(dataset, { timeout: 15_000 })
  return written
}

/** Lab → "Load scale data set" (virtual, nothing written to disk): 583 files, maps m_scale and m_fifty (D22). */
export async function loadScale(page: Page): Promise<void> {
  await gotoApp(page, '/lab')
  const card = page.getByTestId('lab-workspace')
  if (!(await card.textContent())?.includes(`${SCALE.files} files`)) {
    await page.getByRole('button', { name: 'Load scale data set' }).click()
  }
  await expect(card).toContainText(`${SCALE.files} files`, { timeout: 15_000 })
}

/** Resolves when the three Google Fonts faces are loaded (or rejects after the test timeout). */
export async function fontsLoaded(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    const faces = ['16px "Fjalla One"', '400 16px Cantarell', '700 16px Cantarell']
    await Promise.all(faces.map((face) => document.fonts.load(face)))
    await document.fonts.ready
    return faces.every((face) => document.fonts.check(face))
  })
}

/** The ids of the concept nodes that are not faded, sorted. */
export async function brightIds(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<SVGGElement>('[data-concept-id][data-dimmed="false"]')]
      .map((n) => n.dataset.conceptId!)
      .sort(),
  )
}

/** Folders view: opens every folder ("Expand all"), so every row of the map is in the tree. */
export async function expandAllFolders(page: Page): Promise<void> {
  await expect(page.getByTestId('folders-scroller')).toBeVisible()
  const expand = page.getByRole('button', { name: 'Expand all' })
  if (await expand.isVisible().catch(() => false)) await expand.click()
  await expect(page.getByRole('button', { name: 'Collapse all' })).toBeVisible()
}

/** The file count written on a node ("4 files" / "1 file"), read from its text. */
export async function nodeFileCount(page: Page, name: string): Promise<number> {
  const text = (await page.locator(`[data-concept-name="${name}"]`).first().textContent()) ?? ''
  const match = /(\d+)\s+files?/.exec(text)
  return match ? Number(match[1]) : NaN
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** A file row button in a panel or list: its name starts with the file name (or "Open {file}"). */
export function fileButton(page: Page, fileName: string): Locator {
  return page.getByRole('button', { name: new RegExp(`^(Open )?${escapeRe(fileName)}`) }).first()
}
/** The pill of the first relationship on the map (its button is named "Edit relationship: {sentence}"). */
export function firstEdgePill(page: Page): Locator {
  return page.getByRole('button', { name: /^Edit relationship: / }).first()
}

export interface TreeRow {
  kind: 'folder' | 'file'
  conceptId: string
  path?: string
}
/**
 * Every row of the (virtual) Folders tree, top to bottom: scrolls the scroller from the top to the end and collects
 * the rows that were rendered on the way. Rows without a concept (the map's own root row) are left out.
 */
export async function collectTreeRows(page: Page): Promise<TreeRow[]> {
  const scroller = page.getByTestId('folders-scroller')
  await expect(scroller.locator('[data-row-kind]').first()).toBeVisible()
  return scroller.evaluate(async (el) => {
    const seen = new Map<string, { kind: 'folder' | 'file'; conceptId: string; path?: string; top: number }>()
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    el.scrollTop = 0
    await frame()
    for (let guard = 0; guard < 500; guard++) {
      for (const row of el.querySelectorAll<HTMLElement>('[data-row-kind][data-concept-id]')) {
        const kind = row.dataset.rowKind as 'folder' | 'file'
        const key = `${kind}|${row.dataset.conceptId}|${row.dataset.path ?? ''}`
        const top = row.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop
        if (!seen.has(key))
          seen.set(key, { kind, conceptId: row.dataset.conceptId!, path: row.dataset.path, top })
      }
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) break
      el.scrollTop += Math.max(100, el.clientHeight - 80)
      await frame()
    }
    el.scrollTop = 0
    return [...seen.values()]
      .sort((a, b) => a.top - b.top)
      .map((r) => ({ kind: r.kind, conceptId: r.conceptId, path: r.path }))
  })
}

/** Scrolls the Folders tree with the mouse wheel until `row` is on screen. */
export async function scrollTreeTo(page: Page, row: Locator): Promise<void> {
  const scroller = page.getByTestId('folders-scroller')
  await scroller.evaluate((el) => (el.scrollTop = 0))
  const box = (await scroller.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  for (let i = 0; i < 40 && !(await row.isVisible().catch(() => false)); i++) {
    await page.mouse.wheel(0, 300)
    await page.waitForTimeout(50)
  }
  await expect(row).toBeVisible()
}

/** A file row of the Folders tree that is on screen and not linked to `conceptId` yet (to drag onto its folder). */
export async function visibleFileRowNotIn(page: Page, conceptId: string): Promise<Locator> {
  const rows = await collectTreeRows(page)
  const linked = new Set(
    rows.filter((r) => r.kind === 'file' && r.conceptId === conceptId).map((r) => r.path),
  )
  await scrollTreeTo(page, page.locator(`[data-row-kind="folder"][data-concept-id="${conceptId}"]`))
  for (const r of rows.reverse()) {
    if (r.kind !== 'file' || r.conceptId === conceptId || linked.has(r.path)) continue
    const row = page.locator(
      `[data-row-kind="file"][data-concept-id="${r.conceptId}"][data-path="${r.path}"]`,
    )
    if (await row.isVisible().catch(() => false)) return row
  }
  throw new Error(`no file row on screen next to folder ${conceptId}`)
}
