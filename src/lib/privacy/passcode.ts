// src/lib/privacy/passcode.ts — the 4-digit passcode and per-file passwords as salted hashes (R11). Pure: Web Crypto
// only, no store, no DOM. Secrets exist only in this module's arguments: nothing here stores, logs or returns them.
import type { FileLock, PasscodeRecord } from '@/lib/model/types'

export const PASSCODE_LENGTH = 4
export const PASSCODE_ITERATIONS = 600_000 // OWASP Password Storage Cheat Sheet value for PBKDF2-HMAC-SHA256
export const PASSCODE_SALT_BYTES = 16
export const PASSCODE_HASH_BITS = 256
/** A file password: at least 4 characters of any kind (counted as Unicode code points), at most 256. */
export const FILE_PASSWORD_MIN = 4
export const FILE_PASSWORD_MAX = 256
/** The 5th consecutive wrong entry starts the first wait. */
export const MAX_TRIES = 5
export const LOCKOUT_BASE_MS = 30_000
export const LOCKOUT_MAX_MS = 15 * 60_000

type Bytes = Uint8Array<ArrayBuffer> // TS 6: a bare `Uint8Array` is not a BufferSource (it may sit on a SharedArrayBuffer)

export function isPasscodeSupported(): boolean {
  return typeof globalThis.crypto?.subtle?.deriveBits === 'function' // undefined on http:// pages that are not localhost
}
export function isValidPasscode(code: string): boolean {
  return /^\d{4}$/.test(code)
}
export function isValidFilePassword(password: string): boolean {
  if (typeof password !== 'string') return false
  const length = [...password].length
  return length >= FILE_PASSWORD_MIN && length <= FILE_PASSWORD_MAX
}

const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes))
const fromBase64 = (text: string): Bytes => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

async function derive(secret: string, salt: Bytes, iterations: number): Promise<Bytes> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    PASSCODE_HASH_BITS,
  )
  return new Uint8Array(bits)
}

/** The salted hash of any secret (the shared primitive behind the passcode and file passwords). A fresh random salt
 *  every call unless the caller passes one. */
export async function hashSecret(
  secret: string,
  options: { iterations?: number; salt?: Bytes } = {},
): Promise<{ iterations: number; salt: string; hash: string }> {
  const iterations = options.iterations ?? PASSCODE_ITERATIONS
  const salt = options.salt ?? crypto.getRandomValues(new Uint8Array(PASSCODE_SALT_BYTES))
  const hash = await derive(secret, salt, iterations)
  return { iterations, salt: toBase64(salt), hash: toBase64(hash) }
}

/** Never throws: a malformed record is simply `false`. Compares every byte (no early exit). */
export async function verifySecret(
  secret: string,
  record: { iterations: number; salt: string; hash: string },
): Promise<boolean> {
  try {
    if (!Number.isInteger(record.iterations) || record.iterations < 1) return false
    const expected = fromBase64(record.hash)
    const actual = await derive(secret, fromBase64(record.salt), record.iterations)
    let diff = expected.length ^ actual.length
    for (let i = 0; i < actual.length; i++) diff |= actual[i]! ^ (expected[i] ?? 0)
    return diff === 0
  } catch {
    return false
  }
}

/** A fresh random salt every call, so the same digits never give the same record twice. Throws on anything but 4 digits. */
export async function hashPasscode(
  code: string,
  options: { iterations?: number; salt?: Bytes } = {},
): Promise<PasscodeRecord> {
  if (!isValidPasscode(code)) throw new Error('A passcode is exactly 4 digits.')
  return { algo: 'PBKDF2-SHA-256', ...(await hashSecret(code, options)) }
}

/** Never throws: malformed input or a malformed record is simply `false`. Compares every byte (no early exit). */
export async function verifyPasscode(
  code: string,
  record: PasscodeRecord | null | undefined,
): Promise<boolean> {
  if (!record || record.algo !== 'PBKDF2-SHA-256' || !isValidPasscode(code)) return false
  return verifySecret(code, record)
}

/** File passwords are compared in Unicode NFC, so the same word typed on another keyboard layout still matches. */
const normalizePassword = (password: string) => password.normalize('NFC')

/** The lock record of a file password. Throws when the password is shorter than FILE_PASSWORD_MIN characters. */
export async function hashFilePassword(
  password: string,
  options: { iterations?: number; salt?: Bytes } = {},
): Promise<FileLock> {
  if (!isValidFilePassword(password))
    throw new Error(`A file password has at least ${FILE_PASSWORD_MIN} characters.`)
  const { iterations, salt, hash } = await hashSecret(normalizePassword(password), options)
  return { v: 1, salt, hash, iterations }
}

/** Never throws: wrong, malformed or missing input is `false`. */
export async function verifyFilePassword(
  password: string,
  lock: FileLock | null | undefined,
): Promise<boolean> {
  if (!lock || lock.v !== 1 || !isValidFilePassword(password)) return false
  return verifySecret(normalizePassword(password), lock)
}

/** Wait imposed by the n-th consecutive wrong entry: none for 1–4, then 30 s, 1, 2, 4, 8 min, capped at 15 min. */
export function lockoutMs(failures: number): number {
  if (failures < MAX_TRIES) return 0
  return Math.min(LOCKOUT_BASE_MS * 2 ** (failures - MAX_TRIES), LOCKOUT_MAX_MS)
}
