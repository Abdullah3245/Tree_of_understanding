import { defineConfig } from '@playwright/test'
import base from './playwright.config'

// Same projects and specs as playwright.config.ts, against the dev server (R1: "from both npm run dev and a production build").
// Works on Windows too, where `E2E_DEV=1 npm run e2e` is not valid shell syntax. E2E_DEV is also what the build-only
// assertions (the CSP <meta>, D5) test to skip themselves, so it is set here before any spec loads.
process.env.E2E_DEV = '1'
const port = Number(process.env.E2E_PORT) || 5173

export default defineConfig({
  ...base,
  use: { ...base.use, baseURL: `http://localhost:${port}` },
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
})
