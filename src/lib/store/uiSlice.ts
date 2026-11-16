// src/lib/store/uiSlice.ts — toasts. The app shell may add its own fields (dialog host, command palette) to UiSlice.
import { TOAST_DURATION_MS, TOAST_LIMIT, type AppSlice, type UiSlice } from '@/lib/store/types'

let nextToastId = 1
export const createUiSlice: AppSlice<UiSlice> = (set) => ({
  toasts: [],
  pushToast(toast) {
    const id = nextToastId++
    set((s) => ({ toasts: [...s.toasts, { duration: TOAST_DURATION_MS, ...toast, id }].slice(-TOAST_LIMIT) }))
    return id
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
})
