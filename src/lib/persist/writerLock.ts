// src/lib/persist/writerLock.ts — one writing tab per browser profile (Web Locks API). A second tab opens read-only and
// reloads itself as soon as the first one closes, so two tabs can never overwrite each other's index.
export const WRITER_LOCK = 'tou-writer'
/** Resolves true when this tab now holds the lock (kept until the tab closes), false when another tab holds it. */
export function acquireWriterLock(
  onReleasedElsewhere: () => void = () => location.reload(),
): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.locks) return Promise.resolve(true)
  return new Promise((resolve) => {
    void navigator.locks.request(WRITER_LOCK, { ifAvailable: true }, (lock) => {
      resolve(lock !== null)
      if (lock) return new Promise<void>(() => undefined) // never settles: hold for the tab's lifetime
      void navigator.locks.request(WRITER_LOCK, () => {
        onReleasedElsewhere()
        return new Promise<void>(() => undefined)
      })
      return undefined
    })
  })
}
