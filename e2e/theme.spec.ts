// e2e/theme.spec.ts — the light / dark switch in the sidebar footer: it flips the page, a reload keeps the choice
// (applied before the first paint from localStorage), and below 1200 px the rail's button flips it back.
import { gotoApp, waitForApp } from './support/app'
import { expect, test } from './support/fixtures'

const DARK = /(^|\s)dark(\s|$)/

test('the sidebar switch turns dark mode on, a reload keeps it, and the rail button turns it off', async ({
  page,
}) => {
  await gotoApp(page, '/')
  const html = page.locator('html')
  const toggle = page.getByRole('switch', { name: 'Dark mode' })
  await expect(html).not.toHaveClass(DARK)
  await expect(toggle).toHaveAttribute('aria-checked', 'false')

  await page.getByText('Dark mode', { exact: true }).click() // the whole row labels the switch
  await expect(html).toHaveClass(DARK)
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await expect(html).not.toHaveClass(/theme-switching/) // transitions are only off for the flip itself

  await page.reload()
  await waitForApp(page)
  await expect(html).toHaveClass(DARK)
  await expect(page.getByRole('switch', { name: 'Dark mode' })).toHaveAttribute('aria-checked', 'true')

  await page.setViewportSize({ width: 1100, height: 800 })
  await page.getByRole('button', { name: 'Switch to light mode' }).click()
  await expect(html).not.toHaveClass(DARK)
  await expect(page.getByRole('button', { name: 'Switch to dark mode' })).toBeVisible()
})
