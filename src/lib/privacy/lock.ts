// src/lib/privacy/lock.ts — the lock state machine (R11): set / change / remove the passcode, lock, unlock, throttling,
// lock on start, lock after idle time, erase. The only code that ever sets `prefs.locked` or `prefs.passcode`.
import type { Preferences } from '@/lib/model/types'
import { MAX_TRIES, hashPasscode, isValidPasscode, lockoutMs, verifyPasscode } from '@/lib/privacy/passcode'
import { DB_NAME } from '@/lib/persist/db'
import { useAppStore } from '@/lib/store'

/** sessionStorage (per tab, survives a reload): epoch ms of this tab's last activity while it was unlocked. */
export const UNLOCKED_KEY = 'tou.unlocked'
/** sessionStorage: the location hash put aside while locked, so the address bar of a locked app names no map or file. */
export const RETURN_KEY = 'tou.return'
/** sessionStorage: '1' = erase this browser's copy at the next start (see requestLocalReset). */
export const ERASE_KEY = 'tou.erase'
/** localStorage (shared by every tab): {"failures":n,"retryAt":ms}. Counters only, never anything about the digits. */
export const THROTTLE_KEY = 'tou.lock'
export const LOCK_CHANNEL = 'tou-privacy' // BroadcastChannel messages: { type: 'lock' } | { type: 'erased' }
export const LOCKED_HASH = '#/'
const ACTIVITY_WRITE_MS = 15_000

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
type PrefsStore = {
  getState(): { prefs: Preferences; setPrefs(patch: Partial<Preferences>): void }
  subscribe?(listener: () => void): () => void
}
export interface LockDeps {
  store?: PrefsStore
  now?: () => number
  session?: StorageLike | null // null = blocked: every start counts as a new tab
  local?: StorageLike | null // null = blocked: the throttle lives in memory
  iterations?: number // tests pass a small number; production uses PASSCODE_ITERATIONS
  navigationType?: () => string // 'reload' | 'navigate' | 'back_forward' | 'prerender'
}
export interface Throttle {
  failures: number // consecutive wrong entries; 0 after a correct one
  retryAt: number // epoch ms; entries are refused until then (0 = no wait)
}
export type PasscodeCheck =
  | { ok: true }
  | {
      ok: false
      reason: 'wrong' | 'wait' | 'busy' | 'none' // none = no passcode is set
      retryAt: number
      attemptsLeft: number // entries still allowed before a wait is imposed
    }

const storage = (kind: 'sessionStorage' | 'localStorage'): StorageLike | null => {
  try {
    return window[kind]
  } catch {
    return null
  }
}
const navType = (): string => {
  const entry = globalThis.performance?.getEntriesByType?.('navigation')[0] as
    PerformanceNavigationTiming | undefined
  return entry?.type ?? 'navigate'
}
function resolve(deps: LockDeps) {
  return {
    store: deps.store ?? useAppStore,
    now: deps.now ?? Date.now,
    session: deps.session === undefined ? storage('sessionStorage') : deps.session,
    local: deps.local === undefined ? storage('localStorage') : deps.local,
    iterations: deps.iterations,
    navigationType: deps.navigationType ?? navType,
  }
}
const get = (s: StorageLike | null, key: string): string | null => {
  try {
    return s?.getItem(key) ?? null
  } catch {
    return null
  }
}
const put = (s: StorageLike | null, key: string, value: string | null): void => {
  try {
    if (value === null) s?.removeItem(key)
    else s?.setItem(key, value)
  } catch {
    /* storage full or blocked: the tab simply locks on its next start */
  }
}

/* ── throttle ── */
let memoryThrottle: Throttle = { failures: 0, retryAt: 0 }
export function getThrottle(deps: LockDeps = {}): Throttle {
  const { local } = resolve(deps)
  if (!local) return memoryThrottle
  try {
    const raw = JSON.parse(get(local, THROTTLE_KEY) ?? 'null') as Partial<Throttle> | null
    const failures = Number.isInteger(raw?.failures) && raw!.failures! > 0 ? raw!.failures! : 0
    const retryAt = typeof raw?.retryAt === 'number' && raw.retryAt > 0 ? raw.retryAt : 0
    return { failures, retryAt }
  } catch {
    return { failures: 0, retryAt: 0 }
  }
}
function setThrottle(local: StorageLike | null, value: Throttle): void {
  memoryThrottle = value
  put(local, THROTTLE_KEY, value.failures === 0 ? null : JSON.stringify(value))
}
const left = (failures: number) => Math.max(0, MAX_TRIES - failures)

let busy = false
/** The one throttled comparison behind unlock, change, remove and "leave Demo mode". The attempt is counted (synchronously,
 *  in localStorage) BEFORE the hash is compared, so neither a reload nor a second tab gives extra tries. */
export async function checkPasscode(code: string, deps: LockDeps = {}): Promise<PasscodeCheck> {
  const { store, now, local } = resolve(deps)
  const { passcode } = store.getState().prefs
  if (!passcode) return { ok: false, reason: 'none', retryAt: 0, attemptsLeft: 0 }
  const before = getThrottle(deps)
  if (busy) return { ok: false, reason: 'busy', retryAt: before.retryAt, attemptsLeft: left(before.failures) }
  if (now() < before.retryAt) return { ok: false, reason: 'wait', retryAt: before.retryAt, attemptsLeft: 0 }
  busy = true
  try {
    const failures = before.failures + 1
    const wait = lockoutMs(failures)
    const counted: Throttle = { failures, retryAt: wait ? now() + wait : 0 }
    setThrottle(local, counted)
    if (!(await verifyPasscode(code, passcode)))
      return { ok: false, reason: 'wrong', retryAt: counted.retryAt, attemptsLeft: left(failures) }
    setThrottle(local, { failures: 0, retryAt: 0 })
    return { ok: true }
  } finally {
    busy = false
  }
}

/* ── passcode management ── */
/** First passcode. Refuses (false) when one already exists: use changePasscode. The tab stays unlocked. */
export async function setPasscode(code: string, deps: LockDeps = {}): Promise<boolean> {
  const { store, session, local, now, iterations } = resolve(deps)
  if (store.getState().prefs.passcode) return false
  const passcode = await hashPasscode(code, { iterations })
  store.getState().setPrefs({ passcode, locked: false })
  setThrottle(local, { failures: 0, retryAt: 0 })
  put(session, UNLOCKED_KEY, String(now()))
  return true
}
/** Throws when `next` is not 4 digits (checked first, so a typo never costs an attempt). */
export async function changePasscode(
  current: string,
  next: string,
  deps: LockDeps = {},
): Promise<PasscodeCheck> {
  const { store, iterations } = resolve(deps)
  if (!isValidPasscode(next)) throw new Error('A passcode is exactly 4 digits.')
  const check = await checkPasscode(current, deps)
  if (check.ok) store.getState().setPrefs({ passcode: await hashPasscode(next, { iterations }) })
  return check
}
export async function removePasscode(current: string, deps: LockDeps = {}): Promise<PasscodeCheck> {
  const { store, session } = resolve(deps)
  const check = await checkPasscode(current, deps)
  if (check.ok) {
    store.getState().setPrefs({ passcode: null, locked: false })
    put(session, UNLOCKED_KEY, null)
  }
  return check
}

/* ── lock / unlock ── */
function hideRoute(session: StorageLike | null): void {
  if (typeof window === 'undefined' || window.location.hash === LOCKED_HASH || window.location.hash === '')
    return
  if (get(session, RETURN_KEY) === null) put(session, RETURN_KEY, window.location.hash)
  window.history.replaceState(window.history.state, '', LOCKED_HASH)
}
function restoreRoute(session: StorageLike | null): void {
  const hash = get(session, RETURN_KEY)
  put(session, RETURN_KEY, null)
  if (hash && typeof window !== 'undefined') window.history.replaceState(window.history.state, '', hash)
}
/** Locks this tab and tells the app's other tabs to lock. Returns false (and does nothing) when no passcode is set. */
export function lockNow(deps: LockDeps = {}, broadcast = true): boolean {
  const { store, session } = resolve(deps)
  const { prefs, setPrefs } = store.getState()
  if (!prefs.passcode) return false
  put(session, UNLOCKED_KEY, null)
  hideRoute(session)
  if (!prefs.locked) setPrefs({ locked: true })
  if (broadcast && typeof BroadcastChannel === 'function') {
    const channel = new BroadcastChannel(LOCK_CHANNEL)
    channel.postMessage({ type: 'lock' })
    channel.close()
  }
  return true
}
/** The ONLY way out of the lock screen. */
export async function unlock(code: string, deps: LockDeps = {}): Promise<PasscodeCheck> {
  const { store, session, now } = resolve(deps)
  const check = await checkPasscode(code, deps)
  if (check.ok) {
    put(session, UNLOCKED_KEY, String(now()))
    restoreRoute(session) // before the router mounts again
    store.getState().setPrefs({ locked: false })
  }
  return check
}

/** Call once after the store is hydrated and BEFORE the first render, so a locked app never paints its content.
 *  The tab stays unlocked only when it was unlocked, this is a reload of the same tab, and the idle limit has not passed. */
export function applyStartupLock(deps: LockDeps = {}): void {
  const { store, session, now, navigationType } = resolve(deps)
  const { prefs, setPrefs } = store.getState()
  if (!prefs.passcode) {
    if (prefs.locked) setPrefs({ locked: false }) // a lock without a passcode could never be opened
    put(session, RETURN_KEY, null)
    return
  }
  const lastActive = Number(get(session, UNLOCKED_KEY) ?? 0)
  const limit = prefs.autoLockMinutes * 60_000
  const stillOpen =
    !prefs.locked &&
    lastActive > 0 &&
    navigationType() === 'reload' &&
    (limit === 0 || now() - lastActive < limit)
  if (stillOpen) return
  put(session, UNLOCKED_KEY, null)
  hideRoute(session)
  if (!prefs.locked) setPrefs({ locked: true })
}

const ACTIVITY = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const
/** PrivacyGate runs this for the whole life of the page. Locks after `prefs.autoLockMinutes` without input, measured with
 *  timestamps so a sleeping laptop or a throttled background tab still locks. Also obeys messages from other tabs. */
export function startLockWatch(deps: LockDeps = {}): () => void {
  const { store, now, session } = resolve(deps)
  let last = now()
  let written = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = () => store.getState().prefs.autoLockMinutes * 60_000
  const armed = () => {
    const { prefs } = store.getState()
    return !!prefs.passcode && !prefs.locked
  }
  const arm = () => {
    clearTimeout(timer)
    if (armed() && limit() > 0) timer = setTimeout(check, Math.max(1000, limit() - (now() - last)))
  }
  const check = () => {
    if (armed() && limit() > 0 && now() - last >= limit()) lockNow(deps)
    arm()
  }
  const touch = () => {
    last = now()
    if (armed() && last - written >= ACTIVITY_WRITE_MS) {
      written = last
      put(session, UNLOCKED_KEY, String(last))
    }
  }
  const onReturn = () => {
    if (document.visibilityState === 'visible') check()
  }
  touch()
  for (const type of ACTIVITY) window.addEventListener(type, touch, { capture: true, passive: true })
  document.addEventListener('visibilitychange', onReturn)
  window.addEventListener('focus', onReturn)
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(LOCK_CHANNEL) : null
  const onMessage = (e: MessageEvent<unknown>) => {
    const type = (e.data as { type?: string } | null)?.type
    if (type === 'lock') lockNow(deps, false)
    if (type === 'erased') window.location.reload()
  }
  channel?.addEventListener('message', onMessage)
  const unsubscribe = store.subscribe?.(arm) // re-arm when the limit, the passcode or the lock changes
  arm()
  return () => {
    clearTimeout(timer)
    unsubscribe?.()
    for (const type of ACTIVITY) window.removeEventListener(type, touch, { capture: true })
    document.removeEventListener('visibilitychange', onReturn)
    window.removeEventListener('focus', onReturn)
    channel?.removeEventListener('message', onMessage)
    channel?.close()
  }
}

/* ── erase ("Forgot passcode" and "Erase this browser's copy") ── */
/** Asks for the erase and reloads. The erase itself runs first thing in the new page (eraseIfRequested), when no database
 *  connection is open and no autosave can race it. Files on disk and tree-of-understanding.tou are never touched. */
export function requestLocalReset(reload: () => void = () => window.location.reload()): void {
  const session = storage('sessionStorage')
  put(session, UNLOCKED_KEY, null)
  put(session, RETURN_KEY, null)
  put(session, ERASE_KEY, '1')
  if (get(session, ERASE_KEY) !== '1') void deleteLocalData() // storage blocked: best effort, right now
  reload()
}
async function deleteLocalData(timeoutMs = 3000): Promise<boolean> {
  const erased = await new Promise<boolean>((done) => {
    const request = indexedDB.deleteDatabase(DB_NAME)
    const timer = setTimeout(() => done(false), timeoutMs) // another tab still holds the database open
    request.onsuccess = () => (clearTimeout(timer), done(true))
    request.onerror = () => (clearTimeout(timer), done(false))
  })
  if (!erased) return false
  put(storage('localStorage'), THROTTLE_KEY, null)
  memoryThrottle = { failures: 0, retryAt: 0 }
  if (typeof BroadcastChannel === 'function') {
    const channel = new BroadcastChannel(LOCK_CHANNEL)
    channel.postMessage({ type: 'erased' })
    channel.close()
  }
  return true
}
/** Await first in main.tsx, before startWorkspace(). Deletes the app's IndexedDB database (passcode, settings, cached
 *  index, search text, sample imports) when requestLocalReset() asked for it. If the database cannot be deleted the old
 *  passcode still applies. */
export async function eraseIfRequested(): Promise<boolean> {
  const session = storage('sessionStorage')
  if (get(session, ERASE_KEY) !== '1') return false
  const erased = await deleteLocalData()
  if (erased) put(session, ERASE_KEY, null)
  return erased
}

export function resetLockForTests(): void {
  busy = false
  memoryThrottle = { failures: 0, retryAt: 0 }
}
