// The canonical boot sequence (PLAN D6). Written by W0; only integration edits it.
// 1. Watch network use from the first instruction. 2. Honour a pending "erase on next open". 3. Restore the
// workspace (IndexedDB + folder handle). 4. Lock before the first paint if a passcode is set. 5. Render.
// 6. Start the search worker after the first render so it never delays the first paint.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from '@/App'
import { PerfProbe } from '@/lib/perf'
import { startWorkspace } from '@/lib/persist'
import { applyStartupLock, eraseIfRequested, startNetworkMonitor } from '@/lib/privacy'
import { startSearch } from '@/lib/search'
import { applyTheme, readStoredTheme } from '@/lib/theme'
import '@/styles/index.css'

startNetworkMonitor()
// Before anything renders: the stored appearance, so a dark-mode user never sees a light flash (src/lib/theme.ts).
applyTheme(readStoredTheme() ?? 'system')
void (async () => {
  await eraseIfRequested()
  try {
    await startWorkspace()
  } finally {
    applyStartupLock()
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
        <PerfProbe />
      </StrictMode>,
    )
    startSearch()
  }
})()
