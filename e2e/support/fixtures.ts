// e2e/support/fixtures.ts — the `test` every spec imports. Two automatic guards run in EVERY test:
//   net   → R11: no request leaves the computer except to the two Google Fonts hosts, and no WebSocket leaves it at all
//   guard → no uncaught exception and no console.error
import { test as base, expect } from '@playwright/test'
import { FONT_HOSTS, recordNetwork } from './probes'

export interface Guard {
  errors: string[]
  /** Accept console errors matching this pattern in the current test. */
  allow(pattern: RegExp): void
}

export const test = base.extend<{ net: ReturnType<typeof recordNetwork>; guard: Guard }>({
  net: [
    async ({ context }, use) => {
      const net = recordNetwork(context)
      await use(net)
      expect(
        net.foreignHosts().filter((host) => !FONT_HOSTS.includes(host)),
        'hosts contacted besides the app itself and Google Fonts',
      ).toEqual([])
      expect(
        net.sockets.filter((url) => new URL(url).hostname !== 'localhost'),
        'WebSockets to other hosts',
      ).toEqual([])
    },
    { auto: true },
  ],
  guard: [
    async ({ page }, use) => {
      const errors: string[] = []
      const allowed: RegExp[] = []
      page.on('pageerror', (error) => errors.push(`uncaught: ${error.message}`))
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(`console.error: ${message.text()}`)
      })
      await use({ errors, allow: (pattern) => allowed.push(pattern) })
      expect(
        errors.filter((line) => !allowed.some((pattern) => pattern.test(line))),
        'uncaught exceptions and console errors',
      ).toEqual([])
    },
    { auto: true },
  ],
})
export { expect }
