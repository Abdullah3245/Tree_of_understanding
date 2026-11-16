// src/lib/search/slice.ts — time slicing for main-thread work (plan 40 §2.7): indexing never blocks input for long.

interface Scheduler {
  yield?: () => Promise<void>
}

/** Gives the browser a chance to handle input and paint. `scheduler.yield()` (Chrome 129+) keeps our priority. */
export function yieldToMain(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: Scheduler }).scheduler
  if (typeof scheduler?.yield === 'function') return scheduler.yield()
  return new Promise((resolve) => setTimeout(resolve, 0))
}

/** Calls `fn` for every item, yielding to the main thread whenever `budgetMs` has passed. Stops early on abort. */
export async function runSliced<T>(
  items: readonly T[],
  fn: (item: T) => void,
  budgetMs = 8,
  signal?: AbortSignal,
): Promise<void> {
  let sliceStart = performance.now()
  for (let i = 0; i < items.length; i++) {
    if (signal?.aborted) return
    fn(items[i]!)
    if (performance.now() - sliceStart >= budgetMs && i < items.length - 1) {
      await yieldToMain()
      sliceStart = performance.now()
    }
  }
}
