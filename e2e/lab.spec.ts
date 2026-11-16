// e2e/lab.spec.ts — the Requirement lab: every automatic check runs on this computer and none fails or is unwired.
import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { gotoApp, loadScale, waitForApp } from './support/app'
import { expect, test } from './support/fixtures'

async function runAll(page: Page): Promise<void> {
  const button = page.getByRole('button', { name: 'Run all checks' })
  await button.click()
  // done = the button is back and no card is idle or running
  await expect
    .poll(
      async () =>
        (await button.isEnabled()) &&
        (await page
          .locator('[data-testid^="lab-check-"]:is([data-status="idle"], [data-status="running"])')
          .count()) === 0,
      { timeout: 60_000 },
    )
    .toBe(true)
}

test('sample workspace: Run all checks → nothing fails, nothing is unwired', async ({ page }) => {
  test.setTimeout(90_000)
  await gotoApp(page, '/lab')
  await expect(page.locator('[data-testid^="lab-check-"]')).toHaveCount(13)
  await runAll(page)
  // the dev server serves unbundled modules: its reopen time is not the build's, so r8-reopen is left out there
  const fails = process.env.E2E_DEV
    ? '[data-status="fail"]:not([data-testid="lab-check-r8-reopen"])'
    : '[data-status="fail"]'
  await expect(page.locator(fails)).toHaveCount(0)
  await expect(page.getByText('is not wired')).toHaveCount(0)
})

test('scale data set: listing, map, focus and index pass; reopen passes after a reload; the report has 0 fails', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await loadScale(page)
  await runAll(page)
  for (const id of ['r3-listing', 'r5-map', 'r6-focus', 'r8-index', 'r9-search'])
    await expect(page.getByTestId(`lab-check-${id}`), id).toHaveAttribute('data-status', 'pass')

  await page.reload()
  await waitForApp(page)
  if (!process.env.E2E_DEV) {
    // the dev server serves unbundled modules; the 1 s reopen budget is for the build
    await page.getByRole('button', { name: /^Run R8: Reopening/ }).click()
    await expect(page.getByTestId('lab-check-r8-reopen')).toHaveAttribute('data-status', 'pass')
  }
  await runAll(page)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download report' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^lab-report-.+\.json$/)
  const report = JSON.parse(await readFile((await file.path())!, 'utf8')) as {
    totals: Record<string, number>
    results: unknown[]
  }
  expect(report.results).toHaveLength(13)
  if (!process.env.E2E_DEV) expect(report.totals.fail).toBe(0)
})
