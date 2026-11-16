// src/lib/model/ids.ts
import type { Id } from '@/lib/model/types'
const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz'
export type IdPrefix = 'm' | 'c' | 'e' | 'u'
/** `${prefix}_${10 random chars}` from crypto.getRandomValues (36^10 ≈ 3.6e15 values). */
export function newId(prefix: IdPrefix): Id {
  const bytes = crypto.getRandomValues(new Uint8Array(10))
  let out = prefix + '_'
  for (const b of bytes) out += ALPHABET[b % 36]
  return out
}
export function newToken(length = 12): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  let out = ''
  for (const b of bytes) out += ALPHABET[b % 36]
  return out
}
