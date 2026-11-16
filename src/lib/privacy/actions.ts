// src/lib/privacy/actions.ts — the store-touching privacy actions: the Demo-mode switch and marking files.
import { plural } from '@/lib/copy'
import type { FilePath } from '@/lib/model/types'
import { isRecordEmpty } from '@/lib/model/validate'
import { demoSummary } from '@/lib/privacy/demo'
import { checkPasscode, type LockDeps, type PasscodeCheck } from '@/lib/privacy/lock'
import { selectView, useAppStore } from '@/lib/store'
import { HISTORY_LABEL } from '@/lib/store/messages'

export type PrivacyFlag = 'private' | 'note'
export const PRIVACY_TOAST = {
  demoOn: (hidden: number, blurred: number) =>
    hidden + blurred === 0
      ? 'Demo mode is on. Nothing is marked private yet.'
      : `Demo mode is on. ${plural(hidden, 'private file')} hidden, ${plural(blurred, 'note preview')} blurred.`,
  demoOff: 'Demo mode is off. Private files and your name are showing again.',
  hiddenFile: 'That file is hidden in Demo mode.',
  marked: (flag: PrivacyFlag, value: boolean, count: number, hiddenNow: boolean) =>
    flag === 'private'
      ? value
        ? `${plural(count, 'file')} marked private.${hiddenNow ? ' Hidden while Demo mode is on.' : ''}`
        : `${plural(count, 'file')} no longer private.`
      : value
        ? `${plural(count, 'file')} marked as personal ${count === 1 ? 'note' : 'notes'}.`
        : `${plural(count, 'file')} no longer marked as personal ${count === 1 ? 'note' : 'notes'}.`,
} as const

/** THE Demo-mode switch for turning it ON (UI turns it off only through leaveDemo). Turning it on also empties the undo /
 *  redo history (so Undo can never bring back a file that "Mark private" has just hidden), drops every toast (an older toast
 *  may name a file) and clears link mode, the label popover and the drop highlight (they may hold private paths) — all in
 *  ONE store update, so every screen changes in the same render. Returns false when nothing changed. */
export function setDemo(on: boolean, store = useAppStore): boolean {
  const state = store.getState()
  if (state.prefs.demoMode === on) return false
  store.setState((s) => ({
    prefs: { ...s.prefs, demoMode: on },
    ...(on
      ? {
          past: [],
          future: [],
          toasts: [],
          lastLinked: null,
          linking: null,
          pendingLink: null,
          dropTarget: null,
        }
      : {}),
  }))
  const summary = demoSummary(selectView(store.getState()))
  state.pushToast({
    kind: 'info',
    message: on ? PRIVACY_TOAST.demoOn(summary.privateCount, summary.noteCount) : PRIVACY_TOAST.demoOff,
  })
  return true
}
/** True when turning Demo mode off must ask for the passcode first (a passcode is set). */
export const leaveDemoNeedsPasscode = (store = useAppStore): boolean => !!store.getState().prefs.passcode
/** The only way to turn Demo mode OFF. With a passcode set, `code` is checked through the shared throttle first, so a
 *  visitor cannot reveal private files by flipping the switch. Without a passcode `code` is ignored. */
export async function leaveDemo(
  code?: string,
  store = useAppStore,
  deps: LockDeps = {},
): Promise<PasscodeCheck> {
  if (leaveDemoNeedsPasscode(store)) {
    const check = await checkPasscode(code ?? '', { ...deps, store })
    if (!check.ok) return check
  }
  setDemo(false, store)
  return { ok: true }
}

const LABEL: Record<PrivacyFlag, [on: string, off: string]> = {
  private: [HISTORY_LABEL.privateFile, HISTORY_LABEL.publicFile],
  note: [HISTORY_LABEL.noteFile, HISTORY_LABEL.plainFile],
}
/** Marks one or many files. One history entry. A toast with Undo appears when several files change or when the change
 *  hides files right now (Demo mode on); a single toggle is silent, like starring. Returns how many files changed. */
export function markFiles(
  paths: readonly FilePath[],
  flag: PrivacyFlag,
  value: boolean,
  store = useAppStore,
): number {
  const { scan, index, prefs, commit } = store.getState()
  const changing = [...new Set(paths)].filter(
    (p) => !!index.files[p]?.[flag] !== value && (index.files[p] !== undefined || scan.byPath.has(p)),
  )
  if (changing.length === 0) return 0
  const hiddenNow = prefs.demoMode && flag === 'private' && value
  const done = commit(
    LABEL[flag][value ? 0 : 1],
    (draft) => {
      for (const path of changing) {
        const file = scan.byPath.get(path)
        const rec =
          draft.files[path] ??
          (file ? (draft.files[path] = { size: file.size, modified: file.modified, links: [] }) : undefined)
        if (!rec) continue
        if (value) rec[flag] = true
        else delete rec[flag]
        if (isRecordEmpty(rec)) delete draft.files[path]
      }
    },
    {
      toast:
        changing.length > 1 || hiddenNow
          ? PRIVACY_TOAST.marked(flag, value, changing.length, hiddenNow)
          : false,
    },
  )
  return done ? changing.length : 0
}
