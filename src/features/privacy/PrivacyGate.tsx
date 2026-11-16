// src/features/privacy/PrivacyGate.tsx — renders the app, or the lock screen INSTEAD of it (plan 50 §3.3, PLAN D14).
// While locked the router, shell, toasts and portals are unmounted, so no file or map name is anywhere in the DOM; the
// tab title is generic and the address bar stays at #/. The store, autosave and rescans keep running underneath.
import { useEffect, useLayoutEffect, type ReactNode } from 'react'
import { AnimatePresence } from 'motion/react'
import { LOCKED_HASH, RETURN_KEY, startLockWatch } from '@/lib/privacy/lock'
import { useAppStore } from '@/lib/store'
import { LOCK_COPY } from '@/features/privacy/copy'
import { LockScreen } from '@/features/privacy/LockScreen'
import { usePrivacyShortcuts } from '@/features/privacy/usePrivacyShortcuts'

export interface PrivacyGateProps {
  children: ReactNode
}

/** Tells a mounted HashRouter that the address changed under it (history.replaceState does not notify anyone).
 *  Harmless when the gate wraps the router: the router is not mounted while locked and reads the address on mount. */
function syncRouter(): void {
  window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }))
}

function session(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

/** Puts the current route aside (if lock.ts has not already) and shows #/ in the address bar. */
function hideAddress(remember: boolean): boolean {
  const hash = window.location.hash
  if (hash === LOCKED_HASH) return false
  if (remember && hash !== '') {
    try {
      const store = session()
      if (store && store.getItem(RETURN_KEY) === null) store.setItem(RETURN_KEY, hash)
    } catch {
      /* storage blocked: the student lands on Home after unlocking */
    }
  }
  window.history.replaceState(window.history.state, '', LOCKED_HASH)
  return true
}

/** While locked: generic tab title, and any address typed or reached with Back is replaced by #/. */
function useLockedDocument(locked: boolean): void {
  useLayoutEffect(() => {
    if (!locked) return
    const previousTitle = document.title
    document.title = LOCK_COPY.documentTitle
    if (hideAddress(true)) syncRouter()
    const guard = () => {
      if (hideAddress(false)) syncRouter()
    }
    window.addEventListener('hashchange', guard)
    window.addEventListener('popstate', guard)
    return () => {
      window.removeEventListener('hashchange', guard)
      window.removeEventListener('popstate', guard)
      if (document.title === LOCK_COPY.documentTitle) document.title = previousTitle
      syncRouter() // unlock() has put the route back in the address bar
    }
  }, [locked])
}

export function PrivacyGate({ children }: PrivacyGateProps) {
  const locked = useAppStore((s) => s.prefs.locked)
  usePrivacyShortcuts()
  useEffect(() => startLockWatch(), [])
  useLockedDocument(locked)
  return (
    <>
      {locked ? null : children}
      <AnimatePresence>{locked && <LockScreen key="lock-screen" />}</AnimatePresence>
    </>
  )
}
