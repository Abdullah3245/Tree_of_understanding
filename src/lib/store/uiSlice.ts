// src/lib/store/uiSlice.ts — toasts and the files unlocked in this tab. The app shell may add its own fields (dialog
// host, command palette) to UiSlice.
import { TOAST_DURATION_MS, TOAST_LIMIT, type AppSlice, type UiSlice } from '@/lib/store/types'

let nextToastId = 1
export const EMPTY_SET: ReadonlySet<never> = new Set()
export const createUiSlice: AppSlice<UiSlice> = (set, get) => ({
  toasts: [],
  pushToast(toast) {
    const id = nextToastId++
    set((s) => ({ toasts: [...s.toasts, { duration: TOAST_DURATION_MS, ...toast, id }].slice(-TOAST_LIMIT) }))
    return id
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  unlockedFiles: EMPTY_SET,
  setFileUnlocked: (path, unlocked) =>
    set((s) => {
      if (s.unlockedFiles.has(path) === unlocked) return s
      const next = new Set(s.unlockedFiles)
      if (unlocked) next.add(path)
      else next.delete(path)
      return { unlockedFiles: next }
    }),
  relockAllFiles() {
    const count = get().unlockedFiles.size
    if (count) set({ unlockedFiles: EMPTY_SET })
    return count
  },
})
