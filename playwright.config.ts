import { defineConfig } from '@playwright/test'

// `npm run e2e`      → project "chrome" (playwright test --project=chrome): the production build served by `vite preview` (4173). Needs an up-to-date dist/.
// `npm run e2e:dev`  → the same specs against `vite dev` (5173), through playwright.dev.config.ts.
// `npm run e2e:perf` → project "perf" (*.perf.spec.ts): frame-rate and timing budgets, one worker, never in CI.
// E2E_PORT points the run at a server that is already up on another port (reused locally, never in CI).
const dev = !!process.env.E2E_DEV
const port = Number(process.env.E2E_PORT) || (dev ? 5173 : 4173)
const serve = dev ? 'npm run dev --' : 'npm run preview --'

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  // channel 'chrome' = the installed Google Chrome; never run `npx playwright install`
  use: {
    baseURL: `http://localhost:${port}`,
    channel: 'chrome',
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chrome', testIgnore: /\.perf\.spec\.ts$/ },
    // measured alone, one worker: npm run e2e:perf (never in CI)
    { name: 'perf', testMatch: /\.perf\.spec\.ts$/, workers: 1, timeout: 90_000 },
  ],
  webServer: {
    command: `${serve} --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
})
