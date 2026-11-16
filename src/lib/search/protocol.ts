// src/lib/search/protocol.ts — the messages between the page and the extract worker (plan 40 §2.1). Pure.
// pdf.js's fake worker posts its own messages on the same scope (a `ready` handshake, …), so both sides ignore
// anything that is not one of these shapes.
import type { ExtractKind } from '@/lib/search/extractText'

export type ExtractRequest = { type: 'extract'; id: number; kind: ExtractKind; data: ArrayBuffer }
export type ExtractFailure = 'password' | 'corrupt' | 'too-large' | 'timeout' | 'unknown'
export type ExtractResponse =
  | { type: 'extracted'; id: number; text: string; pages: number; truncated: boolean; ms: number }
  | { type: 'extract-failed'; id: number; reason: ExtractFailure; message: string; ms: number }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

export function isExtractRequest(v: unknown): v is ExtractRequest {
  return isObject(v) && v.type === 'extract' && typeof v.id === 'number'
}

export function isExtractResponse(v: unknown): v is ExtractResponse {
  return isObject(v) && (v.type === 'extracted' || v.type === 'extract-failed') && typeof v.id === 'number'
}

/** Maps an error thrown while reading a file to a failure reason (pdf.js exception names, fflate errors). */
export function failureOf(error: unknown): ExtractFailure {
  const name = isObject(error) && typeof error.name === 'string' ? error.name : ''
  const message = isObject(error) && typeof error.message === 'string' ? error.message : String(error)
  if (name === 'PasswordException') return 'password'
  if (name === 'InvalidPDFException' || name === 'FormatError') return 'corrupt'
  // fflate: "invalid zip data", "unexpected EOF", "invalid block type", …; officeText: "not a readable …"
  if (/zip|eof|invalid|corrupt|not a readable|unexpected end/i.test(message)) return 'corrupt'
  return 'unknown'
}
