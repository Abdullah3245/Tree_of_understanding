// src/features/privacy/lockActions.ts — "Lock now" for the UI (Settings, palette, profile menu, ⌘⇧L) and the
// passcode-exists hook the shell uses to label it.
import { relockAllFiles } from '@/lib/privacy/fileLock'
import { lockNow as lockWorkspace } from '@/lib/privacy/lock'
import { useAppStore } from '@/lib/store'
import { LOCK_COPY } from '@/features/privacy/copy'

/** Settings route for a section, as a hash so it works inside or outside the router. */
export function goToSettings(section: string): void {
  window.location.hash = `#/settings/${section}`
}

/** True when a passcode exists, so "Lock now" can actually lock (otherwise offer "Set a passcode…"). */
export function useLockAvailable(): boolean {
  return useAppStore((s) => s.prefs.passcode !== null)
}

/** Locks every tab of the app. Without a passcode it opens Settings › Lock screen and says why instead; the files
 *  unlocked with their password in this tab lock again either way. */
export function lockNow(): void {
  if (lockWorkspace()) return
  relockAllFiles()
  goToSettings('lock')
  useAppStore.getState().pushToast({ kind: 'info', message: LOCK_COPY.needsPasscode })
}

/** True for ⌘⇧L on macOS and Ctrl+Shift+L elsewhere (D14: never ⌘L, which Chrome keeps for the address bar). */
export function isLockShortcut(
  e: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'metaKey' | 'ctrlKey' | 'altKey'>,
) {
  return e.key.toLowerCase() === 'l' && e.shiftKey && (e.metaKey || e.ctrlKey) && !e.altKey
}
