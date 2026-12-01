// src/lib/privacy/fileLock.ts — "Lock with password" for one file (R11, R4). An IN-APP lock: the file on disk is never
// read, changed or copied by these actions. The password becomes a salted PBKDF2 hash on the file's record in the .tou
// index (so it travels with the folder); unlocking is remembered in memory for this tab only and writes nothing.
// Wrong passwords are throttled like the workspace passcode: the attempt is counted before the hash is compared.
import type { FilePath } from '@/lib/model/types'
import { checkPasscode, type PasscodeCheck } from '@/lib/privacy/lock'
import {
  MAX_TRIES,
  hashFilePassword,
  isValidFilePassword,
  lockoutMs,
  verifyFilePassword,
} from '@/lib/privacy/passcode'
import { useAppStore } from '@/lib/store'
import type { AppState } from '@/lib/store/types'

/** localStorage (shared by every tab): {"failures":n,"retryAt":ms}, one counter for every file lock. Never a path. */
export const FILE_THROTTLE_KEY = 'tou.filelock'

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
type StoreLike = { getState(): AppState }
export interface FileLockDeps {
  store?: StoreLike
  now?: () => number
  local?: StorageLike | null // null = blocked: the throttle lives in memory
  iterations?: number // tests pass a small number; production uses PASSCODE_ITERATIONS
}
export type FileLockCheck =
  | { ok: true }
  | {
      ok: false
      reason: 'wrong' | 'wait' | 'busy' | 'none' // none = the file has no lock
      retryAt: number
      attemptsLeft: number
    }
interface Throttle {
  failures: number
  retryAt: number
}

const defaultLocal = (): StorageLike | null => {
  try {
    return window.localStorage
  } catch {
    return null
  }
}
function resolve(deps: FileLockDeps) {
  return {
    store: deps.store ?? useAppStore,
    now: deps.now ?? Date.now,
    local: deps.local === undefined ? defaultLocal() : deps.local,
    iterations: deps.iterations,
  }
}

let memoryThrottle: Throttle = { failures: 0, retryAt: 0 }
function readThrottle(local: StorageLike | null): Throttle {
  if (!local) return memoryThrottle
  try {
    const raw = JSON.parse(local.getItem(FILE_THROTTLE_KEY) ?? 'null') as Partial<Throttle> | null
    const failures = Number.isInteger(raw?.failures) && raw!.failures! > 0 ? raw!.failures! : 0
    const retryAt = typeof raw?.retryAt === 'number' && raw.retryAt > 0 ? raw.retryAt : 0
    return { failures, retryAt }
  } catch {
    return { failures: 0, retryAt: 0 }
  }
}
function writeThrottle(local: StorageLike | null, value: Throttle): void {
  memoryThrottle = value
  try {
    if (value.failures === 0) local?.removeItem(FILE_THROTTLE_KEY)
    else local?.setItem(FILE_THROTTLE_KEY, JSON.stringify(value))
  } catch {
    /* storage full or blocked: the in-memory counter still applies in this tab */
  }
}
export function getFileLockThrottle(deps: FileLockDeps = {}): Throttle {
  return readThrottle(resolve(deps).local)
}
const left = (failures: number) => Math.max(0, MAX_TRIES - failures)

/** Locks a file with a new password (one undo step). Throws when the password is too short; false when the file is
 *  already locked, unknown, or this tab is read-only. */
export async function lockFile(path: FilePath, password: string, deps: FileLockDeps = {}): Promise<boolean> {
  const { store, iterations } = resolve(deps)
  if (!isValidFilePassword(password)) throw new Error('A file password has at least 4 characters.')
  if (store.getState().index.files[path]?.lock) return false
  const lock = await hashFilePassword(password, { iterations })
  if (store.getState().index.files[path]?.lock) return false // locked meanwhile (another dialog)
  return store.getState().setFileLock(path, lock)
}

let busy = false
/** The one throttled comparison behind Unlock and Remove lock. */
export async function checkFilePassword(
  path: FilePath,
  password: string,
  deps: FileLockDeps = {},
): Promise<FileLockCheck> {
  const { store, now, local } = resolve(deps)
  const lock = store.getState().index.files[path]?.lock
  if (!lock) return { ok: false, reason: 'none', retryAt: 0, attemptsLeft: 0 }
  const before = readThrottle(local)
  if (busy) return { ok: false, reason: 'busy', retryAt: before.retryAt, attemptsLeft: left(before.failures) }
  if (now() < before.retryAt) return { ok: false, reason: 'wait', retryAt: before.retryAt, attemptsLeft: 0 }
  busy = true
  try {
    const failures = before.failures + 1
    const wait = lockoutMs(failures)
    const counted: Throttle = { failures, retryAt: wait ? now() + wait : 0 }
    writeThrottle(local, counted)
    if (!(await verifyFilePassword(password, lock)))
      return { ok: false, reason: 'wrong', retryAt: counted.retryAt, attemptsLeft: left(failures) }
    writeThrottle(local, { failures: 0, retryAt: 0 })
    return { ok: true }
  } finally {
    busy = false
  }
}

/** Shows the file in this tab until a reload, the workspace lock or "Lock again". Writes nothing anywhere. */
export async function unlockFile(
  path: FilePath,
  password: string,
  deps: FileLockDeps = {},
): Promise<FileLockCheck> {
  const { store } = resolve(deps)
  const check = await checkFilePassword(path, password, deps)
  if (check.ok) store.getState().setFileUnlocked(path, true)
  return check
}

/** Removes the lock with the file's password (one undo step: Undo brings the lock back). */
export async function removeFileLock(
  path: FilePath,
  password: string,
  deps: FileLockDeps = {},
): Promise<FileLockCheck> {
  const { store } = resolve(deps)
  const check = await checkFilePassword(path, password, deps)
  if (check.ok) store.getState().setFileLock(path, null)
  return check
}

/** True when "Forgot password?" must ask for the workspace passcode (Settings › Lock screen) before removing a lock. */
export const forgetNeedsPasscode = (deps: FileLockDeps = {}): boolean =>
  !!resolve(deps).store.getState().prefs.passcode

/** "Forgot password?": removes the lock without the file's password. With a workspace passcode set, `passcode` is checked
 *  through the shared passcode throttle first; without one the caller must have asked for an explicit confirmation. */
export async function forgetFileLock(
  path: FilePath,
  passcode: string | null,
  deps: FileLockDeps = {},
): Promise<PasscodeCheck> {
  const { store } = resolve(deps)
  if (forgetNeedsPasscode(deps)) {
    const check = await checkPasscode(passcode ?? '', { store, local: deps.local, now: deps.now })
    if (!check.ok) return check
  }
  store.getState().setFileLock(path, null)
  return { ok: true }
}

/** "Lock again" for one file. */
export function relockFile(path: FilePath, deps: FileLockDeps = {}): void {
  resolve(deps).store.getState().setFileUnlocked(path, false)
}
/** "Lock all again": returns how many files were open. */
export function relockAllFiles(deps: FileLockDeps = {}): number {
  return resolve(deps).store.getState().relockAllFiles()
}

export function resetFileLockForTests(): void {
  busy = false
  memoryThrottle = { failures: 0, retryAt: 0 }
}
