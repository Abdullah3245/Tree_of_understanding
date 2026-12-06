// src/lib/model/prefs.ts — repairs the Preferences record read back from IndexedDB (PLAN D12 follow-up).
// Boot used to spread the stored object over the defaults, so a value written by an older build (or by hand in DevTools)
// could reach the UI with the wrong type, e.g. `autoLockMinutes: "5"` or `wheelMode: 'mouse'`. Every field is now checked
// against its default; anything unusable falls back to the default. Never throws.
import {
  DEFAULT_PREFERENCES,
  type AutoLockMinutes,
  type PasscodeRecord,
  type Preferences,
  type ThemePreference,
  type WheelMode,
} from '@/lib/model/types'

type Raw = Record<string, unknown>
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)

export const WHEEL_MODES: readonly WheelMode[] = ['auto', 'zoom', 'pan']
export const THEME_PREFERENCES: readonly ThemePreference[] = ['system', 'light', 'dark']
export const AUTO_LOCK_MINUTES: readonly AutoLockMinutes[] = [0, 1, 5, 15, 30]
const FOCUS_DEPTHS: ReadonlyArray<Preferences['focusDepth']> = [1, 2, 'all']
const PANEL_LIMITS = { sidebar: [200, 400], detail: [280, 640] } as const

const oneOf = <T>(allowed: readonly T[], v: unknown, fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback

function passcodeOf(v: unknown): PasscodeRecord | null {
  if (!isObj(v)) return null
  const { algo, iterations, salt, hash } = v
  if (algo !== 'PBKDF2-SHA-256') return null
  if (typeof iterations !== 'number' || !Number.isInteger(iterations) || iterations < 1) return null
  if (typeof salt !== 'string' || !salt || typeof hash !== 'string' || !hash) return null
  return { algo, iterations, salt, hash }
}

function panelSizesOf(v: unknown): Preferences['panelSizes'] {
  const d = DEFAULT_PREFERENCES.panelSizes
  if (!isObj(v)) return { ...d }
  const size = (key: keyof typeof PANEL_LIMITS) => {
    const n = v[key]
    const [min, max] = PANEL_LIMITS[key]
    return typeof n === 'number' && Number.isFinite(n) ? Math.round(Math.min(max, Math.max(min, n))) : d[key]
  }
  return { sidebar: size('sidebar'), detail: size('detail') }
}

/** Stored value (or undefined on a first visit) → a complete, well-typed Preferences object. */
export function sanitizePreferences(stored: unknown): Preferences {
  const d = DEFAULT_PREFERENCES
  const out: Preferences = { ...d, panelSizes: { ...d.panelSizes } }
  if (!isObj(stored)) return out
  // Fields added later by other areas: kept when the stored value has the default's primitive type.
  const loose = out as unknown as Raw
  for (const key of Object.keys(d) as Array<keyof Preferences>) {
    const v = stored[key]
    const def = d[key]
    if (v !== undefined && typeof v === typeof def && (typeof def !== 'object' || def === null))
      loose[key] = v
  }
  const passcode = passcodeOf(stored.passcode)
  const name = typeof stored.studentName === 'string' ? stored.studentName.replace(/\s+/g, ' ').trim() : ''
  const route = stored.lastRoute
  return {
    ...out,
    version: 1,
    // '' exactly = no name chosen yet (set when a real folder replaces the sample's persona); blank text = default
    studentName: stored.studentName === '' ? '' : name.slice(0, 60) || d.studentName,
    passcode,
    // A lock without a passcode could never be opened: drop it rather than trap the student.
    locked: passcode ? out.locked : false,
    focusDepth: oneOf(FOCUS_DEPTHS, stored.focusDepth, d.focusDepth),
    panelSizes: panelSizesOf(stored.panelSizes),
    lastRoute: typeof route === 'string' && route.startsWith('/') ? route : d.lastRoute,
    wheelMode: oneOf(WHEEL_MODES, stored.wheelMode, d.wheelMode),
    autoLockMinutes: oneOf(AUTO_LOCK_MINUTES, stored.autoLockMinutes, d.autoLockMinutes),
    theme: oneOf(THEME_PREFERENCES, stored.theme, d.theme),
  }
}
