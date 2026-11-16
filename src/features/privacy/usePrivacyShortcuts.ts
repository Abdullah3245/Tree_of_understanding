// src/features/privacy/usePrivacyShortcuts.ts — the global lock shortcut (plan 50 §3.4, PLAN D14).
import { useEffect } from 'react'
import { useAppStore } from '@/lib/store'
import { isLockShortcut, lockNow } from '@/features/privacy/lockActions'

/** Mounted once by PrivacyGate: ⌘⇧L / Ctrl+Shift+L locks from anywhere, text fields included. */
export function usePrivacyShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isLockShortcut(e) || useAppStore.getState().prefs.locked) return
      e.preventDefault()
      lockNow()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
