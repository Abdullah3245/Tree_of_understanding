// e2e/a11y.spec.ts — plan 60 §8 checks that need a real browser: Tab order on Home, every button named, every text
// pair on /styles at 4.5:1 or better (computed in the page), no text under 12 px on the main screens.
import { gotoApp } from './support/app'
import { expect, test } from './support/fixtures'

test('Home: Tab reaches the search trigger before the first map card', async ({ page }) => {
  await gotoApp(page, '/')
  const order: string[] = []
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab')
    order.push(
      await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null
        return `${el?.getAttribute('aria-label') ?? ''}|${el?.textContent?.trim().slice(0, 40) ?? ''}`
      }),
    )
  }
  const search = order.findIndex((s) => /Search concepts/i.test(s))
  const card = order.findIndex((s) => /^Open (Algorithms|Biology|HCI) map\|/.test(s))
  expect(search, order.join('\n')).toBeGreaterThanOrEqual(0)
  expect(card).toBeGreaterThan(search)
})

for (const hash of ['/', '/map/m_algorithms', '/library/all', '/lab', '/settings/profile'])
  test(`every button on ${hash} has an accessible name`, async ({ page }) => {
    await gotoApp(page, hash)
    const unnamed = await page.getByRole('button').evaluateAll((buttons) =>
      buttons
        .filter((b) => {
          const name =
            b.getAttribute('aria-label') ??
            (b.getAttribute('aria-labelledby')
              ? document.getElementById(b.getAttribute('aria-labelledby')!)?.textContent
              : null) ??
            b.textContent ??
            b.getAttribute('title')
          return !name?.trim()
        })
        .map((b) => b.outerHTML.slice(0, 120)),
    )
    expect(unnamed).toEqual([])
  })

test('/styles: every text pair of the palette reads at 4.5:1 or better', async ({ page }) => {
  await gotoApp(page, '/styles')
  await expect(page.locator('[data-pair-ratio]').first()).toBeAttached()
  const ratios = await page
    .locator('[data-pair-ratio]')
    .evaluateAll((els) => els.map((el) => Number(el.getAttribute('data-pair-ratio'))))
  expect(ratios.length).toBeGreaterThanOrEqual(16)
  for (const r of ratios) expect(r).toBeGreaterThanOrEqual(4.5)
})

for (const hash of ['/', '/map/m_algorithms', '/map/m_algorithms?view=folders', '/library/all', '/lab'])
  test(`no visible text under 12 px on ${hash}`, async ({ page }) => {
    await gotoApp(page, hash)
    const small = await page.evaluate(() => {
      const out: string[] = []
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const el = node.parentElement
        if (!el || !node.textContent?.trim()) continue
        const rect = el.getBoundingClientRect()
        if (rect.width === 0 || rect.height === 0 || el.closest('.sr-only')) continue
        const style = getComputedStyle(el)
        if (style.visibility === 'hidden' || style.opacity === '0') continue
        // SVG text on the map scales with the zoom; it is checked at 100 % by the map tests
        if (el.closest('svg')) continue
        if (parseFloat(style.fontSize) < 12)
          out.push(`${node.textContent.trim().slice(0, 30)} (${style.fontSize})`)
      }
      return out
    })
    expect(small).toEqual([])
  })
