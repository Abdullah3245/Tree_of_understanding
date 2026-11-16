// src/lib/privacy/passcode.ts — the 4-digit passcode as a salted hash (R11). Pure: Web Crypto only, no store, no DOM.
// The digits exist only in this module's arguments: nothing here stores, logs or returns them.
import type { PasscodeRecord } from '@/lib/model/types'

export const PASSCODE_LENGTH = 4
export const PASSCODE_ITERATIONS = 600_000 // OWASP Password Storage Cheat Sheet value for PBKDF2-HMAC-SHA256
export const PASSCODE_SALT_BYTES = 16
export const PASSCODE_HASH_BITS = 256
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

const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes))
const fromBase64 = (text: string): Bytes => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

async function derive(code: string, salt: Bytes, iterations: number): Promise<Bytes> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    PASSCODE_HASH_BITS,
  )
  return new Uint8Array(bits)
}

/** A fresh random salt every call, so the same digits never give the same record twice. Throws on anything but 4 digits. */
export async function hashPasscode(
  code: string,
  options: { iterations?: number; salt?: Bytes } = {},
): Promise<PasscodeRecord> {
  if (!isValidPasscode(code)) throw new Error('A passcode is exactly 4 digits.')
  const iterations = options.iterations ?? PASSCODE_ITERATIONS
  const salt = options.salt ?? crypto.getRandomValues(new Uint8Array(PASSCODE_SALT_BYTES))
  const hash = await derive(code, salt, iterations)
  return { algo: 'PBKDF2-SHA-256', iterations, salt: toBase64(salt), hash: toBase64(hash) }
}

/** Never throws: malformed input or a malformed record is simply `false`. Compares every byte (no early exit). */
export async function verifyPasscode(
  code: string,
  record: PasscodeRecord | null | undefined,
): Promise<boolean> {
  if (!record || record.algo !== 'PBKDF2-SHA-256' || !isValidPasscode(code)) return false
  try {
    if (!Number.isInteger(record.iterations) || record.iterations < 1) return false
    const expected = fromBase64(record.hash)
    const actual = await derive(code, fromBase64(record.salt), record.iterations)
    let diff = expected.length ^ actual.length
    for (let i = 0; i < actual.length; i++) diff |= actual[i]! ^ (expected[i] ?? 0)
    return diff === 0
  } catch {
    return false
  }
}

/** Wait imposed by the n-th consecutive wrong entry: none for 1–4, then 30 s, 1, 2, 4, 8 min, capped at 15 min. */
export function lockoutMs(failures: number): number {
  if (failures < MAX_TRIES) return 0
  return Math.min(LOCKOUT_BASE_MS * 2 ** (failures - MAX_TRIES), LOCKOUT_MAX_MS)
}
