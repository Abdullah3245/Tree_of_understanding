// src/lib/persist/index.ts — the app's single workspace controller and its start-up sequence.
// main.tsx:  void startWorkspace().finally(() => createRoot(root).render(<App />))
import { createFolderProvider, isFolderAccessSupported, pickFolder } from '@/lib/fs/folderProvider'
import { createSampleProvider } from '@/lib/fs/sampleProvider'
import { cache } from '@/lib/persist/db'
import { createWorkspaceController } from '@/lib/persist/workspace'
import { acquireWriterLock } from '@/lib/persist/writerLock'
import { courseDataset } from '@/lib/sample/datasets/course'
import { scaleDataset } from '@/lib/sample/datasets/scale'
import { useAppStore } from '@/lib/store'

export const workspace = createWorkspaceController({
  store: useAppStore,
  cache,
  datasets: { sample: courseDataset, scale: scaleDataset },
  folderSupported: isFolderAccessSupported,
  pickFolder,
  folderProvider: createFolderProvider,
  sampleProvider: createSampleProvider,
  acquireWriterLock,
})

let started: Promise<void> | null = null
/** Idempotent. Resolves when the store is hydrated from IndexedDB (no disk access, no text extraction on this path). */
export function startWorkspace(): Promise<void> {
  started ??= (async () => {
    performance.mark('tou:boot-start')
    await workspace.boot()
    performance.mark('tou:hydrated')
    performance.measure('tou:boot', 'tou:boot-start', 'tou:hydrated') // shown by /lab (R8: reopen < 1 s)
    const quiet = (work: Promise<unknown>) => void work.catch(() => undefined)
    document.addEventListener('visibilitychange', () =>
      quiet(document.visibilityState === 'visible' ? workspace.onForeground() : workspace.flush()),
    )
    window.addEventListener('focus', () => quiet(workspace.onForeground()))
    // Each flush starts its IndexedDB put synchronously; whichever of these fires first wins, the rest are no-ops.
    window.addEventListener('pagehide', () => quiet(workspace.flush()))
    window.addEventListener('beforeunload', () => quiet(workspace.flush()))
  })()
  return started
}
