// e2e/hello.spec.ts — R1 (Hello world, from the build and from the dev server) and R2 (Hello styles).
// Runs in both `npm run e2e` (vite preview) and `npm run e2e:dev` (vite dev): R1 asks for both.
import { COMPONENTS, ICONS, PALETTE, STATES } from './support/data'
import { fontsLoaded, gotoApp } from './support/app'
import { expect, test } from './support/fixtures'

test('R1: #/hello says hello world at 1280 × 800 and names the server', async ({ page }) => {
  await gotoApp(page, '/hello')
  expect(page.viewportSize()).toEqual({ width: 1280, height: 800 })
  await expect(page.getByRole('heading', { level: 1, name: 'Hello world' })).toBeVisible()
  await expect(page.getByText(/React 18\.3\.\d+ · TypeScript · Vite/)).toBeVisible()
  await expect(page.getByTestId('build-mode')).toHaveText(
    process.env.E2E_DEV ? 'dev server' : 'production build',
  )
  await expect(page.getByTestId('viewport')).toContainText('1280 × 800')
  // nothing is cut off at this size
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  expect(overflow).toBe(false)
  await page.getByRole('link', { name: 'Hello styles' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Hello styles' })).toBeVisible()
})

test('R2: #/styles shows the palette, the fonts, the icons and 6 components × 4 states', async ({ page }) => {
  const fontCss = page.waitForRequest((r) => r.url().startsWith('https://fonts.googleapis.com/css2'))
  await gotoApp(page, '/styles')

  // Google Fonts: one css2 request that asks for both families
  const css = decodeURIComponent((await fontCss).url())
  expect(css).toContain('Cantarell')
  expect(css).toMatch(/Fjalla[ +]One/)

  // colour: five swatches in brief order, navy and white text on each, a contrast ratio on each
  const swatches = page.locator('[data-swatch]')
  await expect(swatches).toHaveCount(5)
  expect(await swatches.evaluateAll((els) => els.map((e) => e.getAttribute('data-swatch')))).toEqual(PALETTE)
  for (const swatch of await swatches.all()) {
    await expect(swatch.locator('[data-sample="navy"]')).toBeVisible()
    await expect(swatch.locator('[data-sample="white"]')).toBeVisible()
    await expect(swatch).toContainText(/\d+\.\d\d:1/)
  }
  // the swatch really is painted with the token (computed colour = the brand hex)
  const painted = await swatches.evaluateAll((els) =>
    els.map((el) => {
      const swatch = el.firstElementChild as HTMLElement // the painted block above the name
      const rgb = getComputedStyle(swatch).backgroundColor.match(/\d+/g)!.slice(0, 3).map(Number)
      return (
        '#' +
        rgb
          .map((n) => n.toString(16).padStart(2, '0'))
          .join('')
          .toUpperCase()
      )
    }),
  )
  expect(painted).toEqual(PALETTE)

  // type: Fjalla One on the h1, Cantarell 400 and 700 in use
  expect(await fontsLoaded(page)).toBe(true)
  const h1Font = await page
    .getByRole('heading', { level: 1, name: 'Hello styles' })
    .evaluate((el) => getComputedStyle(el).fontFamily)
  expect(h1Font).toMatch(/^"?Fjalla One"?/)
  const weights = await page.locator('[data-font-sample]').evaluateAll((els) =>
    els.map((el) => ({
      id: el.getAttribute('data-font-sample'),
      family: getComputedStyle(el).fontFamily,
      weight: getComputedStyle(el).fontWeight,
    })),
  )
  expect(weights).toContainEqual(expect.objectContaining({ id: 'cantarell-400', weight: '400' }))
  expect(weights).toContainEqual(expect.objectContaining({ id: 'cantarell-700', weight: '700' }))
  for (const w of weights.filter((x) => x.id?.startsWith('cantarell'))) expect(w.family).toMatch(/Cantarell/)

  // icons: the thirteen of the brief, each an svg
  const icons = page.locator('[data-icon]')
  expect(await icons.evaluateAll((els) => els.map((e) => e.getAttribute('data-icon')))).toEqual(ICONS)
  for (const icon of await icons.all()) await expect(icon.locator('svg').first()).toBeVisible()

  // components: exactly 6 × 4 (D25), disabled ones really disabled, the link target only in the strip
  const cells = page.locator('[data-component][data-state]')
  await expect(cells).toHaveCount(COMPONENTS.length * STATES.length)
  for (const component of COMPONENTS)
    for (const state of STATES)
      await expect(page.locator(`[data-component="${component}"][data-state="${state}"]`)).toHaveCount(1)
  for (const cell of await page.locator('[data-component][data-state="disabled"]').all())
    await expect(cell.locator('[disabled], [aria-disabled="true"]').first()).toBeAttached()
  await expect(page.locator('[data-node-state="target"]')).toBeVisible()
  await expect(page.locator('[data-node-state="target"]')).toContainText('Link target')
})

test('R2: no text on /styles is smaller than 12 px', async ({ page }) => {
  await gotoApp(page, '/styles')
  const small = await page.evaluate(() => {
    const out: string[] = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement
      if (!el || !node.textContent?.trim()) continue
      const style = getComputedStyle(el)
      if (style.visibility === 'hidden' || el.closest('.sr-only, [aria-hidden="true"] svg')) continue
      if (parseFloat(style.fontSize) < 12)
        out.push(`${node.textContent.trim().slice(0, 30)} (${style.fontSize})`)
    }
    return out
  })
  expect(small).toEqual([])
})
