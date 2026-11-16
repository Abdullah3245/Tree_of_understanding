// e2e/privacy.spec.ts — R11: nothing leaves this computer but the fonts, Demo mode hides private files everywhere in
// one render, and the passcode lock holds. Plan 50 §7.3 tests 1–3 (PLAN D5), lock strings per D14, the CSP
// assertions only against the build (D5: the dev server sends no CSP).
import { readFile } from 'node:fs/promises'
import type { Locator, Page } from '@playwright/test'
import { COURSE, NOTE, SEARCH_CASES } from './support/data'
import { fileButton, gotoApp, schoolPath, waitForApp } from './support/app'
import { expect, test } from './support/fixtures'
import { localStrings, readPrefs } from './support/idb'
import { FONT_HOSTS } from './support/probes'

const LOCKED = 'This workspace is locked.'
const CODE = '2580'
const PRIVATE_NAMES = COURSE.privatePaths.map((p) =>
  p
    .split('/')
    .at(-1)!
    .replace(/\.[a-z]+$/, ''),
)

const lockScreen = (page: Page) => page.getByRole('dialog', { name: LOCKED })

/** The first sentence of a Markdown note's body, read from the generated folder on disk (independent of the app). */
async function noteFirstSentence(rel: string): Promise<string> {
  const text = await readFile(schoolPath(rel), 'utf8')
  const paragraph = text.split('\n').find((line) => line.trim() !== '' && !line.startsWith('#')) ?? ''
  return (/^[^.!?]*[.!?]/.exec(paragraph.trim())?.[0] ?? paragraph).trim()
}

async function typeDigits(scope: Locator, code: string): Promise<void> {
  await scope.getByRole('textbox', { name: 'Digit 1 of 4' }).focus()
  await scope.page().keyboard.type(code)
}

async function setPasscode(page: Page, code: string): Promise<void> {
  await gotoApp(page, '/settings/lock')
  await page.getByRole('button', { name: 'Set passcode' }).click()
  const dialog = page.getByRole('dialog', { name: 'Set a passcode' })
  await expect(dialog.getByText('Choose a 4-digit passcode')).toBeVisible()
  await typeDigits(dialog, code)
  await expect(dialog.getByText('Enter it again')).toBeVisible()
  await typeDigits(dialog, code)
  const save = dialog.getByRole('button', { name: 'Save passcode' })
  if (await save.isVisible().catch(() => false)) await save.click()
  await expect(dialog).toBeHidden({ timeout: 10_000 }) // PBKDF2 with 600 000 iterations takes a moment
}

async function demoOn(page: Page): Promise<void> {
  const toggle = page.getByRole('switch', { name: 'Demo mode' }).first()
  await toggle.click()
  await expect(toggle).toBeChecked()
}

test('only the fonts leave the computer (plan 50 test 1)', async ({ page, net }) => {
  await gotoApp(page, '/')
  await page
    .getByRole('link', { name: 'Open Algorithms map' })
    .or(page.getByRole('button', { name: 'Open Algorithms map' }))
    .first()
    .click()
  await page.getByRole('button', { name: 'Focus BFS' }).click()
  await fileButton(page, NOTE.name).click()
  await expect(page.getByText(NOTE.phrase).first()).toBeVisible({ timeout: 10_000 })
  await gotoApp(page, '/library/all')
  await page.getByRole('searchbox', { name: 'Search files' }).fill('priority queue')
  await gotoApp(page, '/map/m_algorithms?view=folders')
  await expect(page.getByTestId('folders-scroller')).toBeVisible()
  await gotoApp(page, '/settings/network')
  await expect(page.locator('[data-state="ok"]').first()).toBeVisible()
  await demoOn(page)

  const foreign = net.requests.filter((r) => r.host !== 'localhost')
  expect([...new Set(foreign.map((r) => r.host))].every((h) => FONT_HOSTS.includes(h))).toBe(true)
  expect(foreign.filter((r) => r.method !== 'GET')).toEqual([])
  const names = [
    ...COURSE.bfsFiles,
    ...COURSE.dijkstraFiles,
    ...COURSE.sortingFiles,
    ...PRIVATE_NAMES,
    NOTE.name,
    ...SEARCH_CASES.map((c) => c.query),
  ]
  expect(net.leaks(names)).toEqual([])
})

test('the build sends a CSP that refuses any other host', async ({ page, guard }) => {
  test.skip(!!process.env.E2E_DEV, 'CSP is build-only')
  guard.allow(/Content Security Policy|example\.com/i)
  await gotoApp(page, '/')
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1)
  // Chrome refuses a connect-src violation inside the renderer: in current Chrome (checked on 157) no network request,
  // so no Playwright 'requestfailed', exists for it. The browser's own proof is the securitypolicyviolation event.
  const result = await page.evaluate(async () => {
    const violation = new Promise<{ blockedURI: string; directive: string }>((resolve) =>
      document.addEventListener(
        'securitypolicyviolation',
        (e) => resolve({ blockedURI: e.blockedURI, directive: e.effectiveDirective }),
        { once: true },
      ),
    )
    const outcome = await fetch('https://example.com/x').then(
      () => 'sent',
      () => 'refused',
    )
    return { outcome, violation: await violation }
  })
  expect(result.outcome).toBe('refused')
  expect(result.violation.blockedURI).toMatch(/^https:\/\/example\.com/)
  expect(result.violation.directive).toBe('connect-src')
})

test('Demo mode hides private files on every screen, in one render (plan 50 test 2)', async ({ page }) => {
  await gotoApp(page, '/')
  // one frame after the switch: the greeting and every list already changed
  const toggle = page.getByRole('switch', { name: 'Demo mode' }).first()
  await toggle.click()
  const firstFrame = await page.evaluate(
    () => new Promise<string>((resolve) => requestAnimationFrame(() => resolve(document.body.innerText))),
  )
  expect(firstFrame).toContain('Demo Student')
  expect(firstFrame).not.toContain(COURSE.studentName)
  expect(firstFrame).toContain('Welcome back, Demo Student.')

  const assertClean = async (where: string) => {
    const text = await page.locator('body').innerText()
    for (const name of PRIVATE_NAMES) expect(text, `${where}: ${name}`).not.toContain(name)
    expect(text, where).not.toContain('Jimmy')
  }
  for (const hash of [
    '/',
    '/map/m_algorithms',
    '/map/m_algorithms?view=folders',
    '/library/all',
    '/library/recent',
    '/library/unlinked',
  ]) {
    await gotoApp(page, hash)
    await assertClean(hash)
  }
  // Algorithms: the sidebar count and the map caption both say 23 files; Sorting keeps 2
  await gotoApp(page, '/map/m_algorithms')
  await expect(
    page.getByRole('navigation').getByText(String(COURSE.demo.algorithmsFiles)).first(),
  ).toBeVisible()
  await expect(page.locator('[data-concept-name="Sorting"]')).toContainText(
    `${COURSE.demo.sortingFiles} files`,
  )

  await gotoApp(page, '/library/all')
  await expect(page.getByText(`${COURSE.demo.files} files`, { exact: true }).first()).toBeVisible()
  await page.getByRole('searchbox', { name: 'Search files' }).fill('graded')
  await expect(page.getByText('0 files', { exact: true }).first()).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox', { name: 'Search concepts and files' }).fill('Midterm')
  await expect(page.getByRole('option').filter({ hasText: 'Midterm 1' })).toHaveCount(0)
  await page.keyboard.press('Escape')

  // a link straight to a private file opens nothing
  await page.goto('./#/map/m_algorithms?file=' + encodeURIComponent(COURSE.privatePaths[0]!))
  await waitForApp(page)
  await expect(page).not.toHaveURL(/file=/)
  await assertClean('private file link')

  // a personal note's preview is blurred and its words are not in the page (plan 50 §7.3 test 2)
  const notePath = COURSE.notePaths[0]!
  await gotoApp(page, '/map/m_algorithms?file=' + encodeURIComponent(notePath))
  await expect(page.locator('[data-blurred="true"], [data-testid="blurred-preview"]').first()).toBeVisible()
  const firstSentence = await noteFirstSentence(notePath)
  expect(firstSentence.length).toBeGreaterThan(20)
  expect(await page.locator('body').innerText()).not.toContain(firstSentence)
})

test('the lock holds against Esc, clicks, Tab and reload; the passcode is stored as a salted hash (plan 50 test 3)', async ({
  page,
  context,
}) => {
  test.setTimeout(90_000)
  await setPasscode(page, CODE)
  await gotoApp(page, '/map/m_algorithms')

  // D14: ⌘⇧L locks
  await page.keyboard.press('ControlOrMeta+Shift+l')
  const lock = lockScreen(page)
  await expect(lock).toBeVisible()
  await expect(page.locator('[data-lock-screen]')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.click(5, 5)
  for (let i = 0; i < 6; i++) await page.keyboard.press('Tab')
  await expect(lock).toBeVisible()
  expect(await page.evaluate(() => !!document.activeElement?.closest('[data-lock-screen]'))).toBe(true)
  const behind = await page.locator('body').innerText()
  expect(behind).not.toContain('BFS')
  expect(behind).not.toContain('Algorithms')

  // the lock survives a reload
  await page.reload()
  await expect(lockScreen(page)).toBeVisible()

  // a wrong code says how many tries are left; the right one opens the previous route
  await typeDigits(lockScreen(page), '1111')
  await expect(lockScreen(page)).toContainText('tries left')
  await typeDigits(lockScreen(page), CODE)
  await expect(lockScreen(page)).toBeHidden({ timeout: 10_000 })
  await expect(page).toHaveURL(/#\/map\/m_algorithms/)

  // unlocked stays unlocked on reload; a new page of the same browser starts locked
  await page.reload()
  await waitForApp(page)
  await expect(lockScreen(page)).toHaveCount(0)
  const second = await context.newPage()
  await second.goto('./#/')
  await expect(lockScreen(second)).toBeVisible({ timeout: 15_000 })
  await second.close()

  // stored: PBKDF2-SHA-256, 600 000 iterations, 16-byte salt, 32-byte hash (base64), never the digits
  const passcode = (await readPrefs(page))?.passcode as Record<string, unknown>
  expect(Object.keys(passcode).sort()).toEqual(['algo', 'hash', 'iterations', 'salt'])
  expect(passcode.algo).toBe('PBKDF2-SHA-256')
  expect(passcode.iterations).toBe(600_000)
  expect(String(passcode.salt)).toHaveLength(24)
  expect(String(passcode.hash)).toHaveLength(44)
  const strings = await localStrings(page)
  expect(strings.filter((s) => s.includes(CODE))).toEqual([])
})
