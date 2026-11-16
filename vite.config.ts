import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

// R11: in the production build the browser itself refuses every request that is not the app's own files or
// Google Fonts. Build and preview only: `vite dev` needs an inline React-refresh preamble and a WebSocket.
// Set TOU_CSP=off to build without the policy (debugging only).
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self' blob: data:",
  "worker-src 'self'",
  'frame-src blob:',
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')
const cspEnabled = process.env.TOU_CSP !== 'off'
const contentSecurityPolicy = (): Plugin => ({
  name: 'tou-content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
      injectTo: 'head-prepend',
    },
  ],
})

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), ...(cspEnabled ? [contentSecurityPolicy()] : [])],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  worker: { format: 'es' },
  server: { port: 5173, strictPort: true },
  // The same policy as an HTTP header for `vite preview` (D17); the built index.html carries it as a meta tag.
  preview: { port: 4173, strictPort: true, headers: cspEnabled ? { 'Content-Security-Policy': CSP } : {} },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
    restoreMocks: true,
  },
})
