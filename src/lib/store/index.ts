// src/lib/store/index.ts — the one app store. Components import `useAppStore` from '@/lib/store' and hooks from
// '@/lib/store/hooks'; tests build isolated stores with createAppStore().
import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import { createIndexSlice } from '@/lib/store/indexSlice'
import { createPrefsSlice } from '@/lib/store/prefsSlice'
import { createSelectionSlice } from '@/lib/store/selectionSlice'
import type { AppState } from '@/lib/store/types'
import { createUiSlice } from '@/lib/store/uiSlice'
import { createWorkspaceSlice } from '@/lib/store/workspaceSlice'

export const createAppStore = () =>
  create<AppState>()(
    subscribeWithSelector((...a) => ({
      ...createIndexSlice(...a),
      ...createWorkspaceSlice(...a),
      ...createPrefsSlice(...a),
      ...createUiSlice(...a),
      ...createSelectionSlice(...a),
    })),
  )
export type AppStore = ReturnType<typeof createAppStore>
export const useAppStore = createAppStore()

export * from '@/lib/store/types'
export { DEMO_STUDENT_NAME, buildView, selectView, type ViewInput } from '@/lib/store/view'
