// src/lib/fonts.ts — is each Google Fonts face really in use? (Hello styles shows a tick per face, R2.)
// index.html loads Cantarell 400/700 and Fjalla One from Google Fonts; nothing is self-hosted.
import { useEffect, useState } from 'react'

export interface FontStatus {
  cantarell400: boolean
  cantarell700: boolean
  fjalla: boolean
  /** document.fonts.ready has resolved at least once (until then the three flags are not final). */
  ready: boolean
}

export const FONT_FACES = {
  cantarell400: '400 16px Cantarell',
  cantarell700: '700 16px Cantarell',
  fjalla: '16px "Fjalla One"',
} as const

const INITIAL: FontStatus = { cantarell400: false, cantarell700: false, fjalla: false, ready: false }

function fontSet(): FontFaceSet | null {
  return typeof document !== 'undefined' && 'fonts' in document ? document.fonts : null
}

/** Synchronous check of the three faces. `ready` is whatever the caller says. */
export function checkFonts(ready: boolean): FontStatus {
  const fonts = fontSet()
  if (!fonts) return { ...INITIAL, ready }
  const check = (face: string) => {
    try {
      // check() is true for faces that are not declared at all; require a matching loaded FontFace as well.
      if (!fonts.check(face)) return false
      const family = face.includes('Fjalla') ? 'Fjalla One' : 'Cantarell'
      const weight = face.startsWith('700') ? '700' : '400'
      for (const f of fonts) {
        if (
          f.family.replace(/["']/g, '') === family &&
          f.status === 'loaded' &&
          (family !== 'Cantarell' || f.weight === weight)
        )
          return true
      }
      return false
    } catch {
      return false
    }
  }
  return {
    cantarell400: check(FONT_FACES.cantarell400),
    cantarell700: check(FONT_FACES.cantarell700),
    fjalla: check(FONT_FACES.fjalla),
    ready,
  }
}

const same = (a: FontStatus, b: FontStatus) =>
  a.cantarell400 === b.cantarell400 &&
  a.cantarell700 === b.cantarell700 &&
  a.fjalla === b.fjalla &&
  a.ready === b.ready

/** Live status of the three faces; re-checked when document.fonts finishes loading anything. */
export function useFontStatus(): FontStatus {
  const [status, setStatus] = useState<FontStatus>(INITIAL)
  useEffect(() => {
    const fonts = fontSet()
    if (!fonts) return
    let cancelled = false
    let readySeen = false
    const update = () => {
      if (cancelled) return
      const next = checkFonts(readySeen)
      setStatus((prev) => (same(prev, next) ? prev : next))
    }
    void fonts.ready.then(() => {
      readySeen = true
      update()
    })
    fonts.addEventListener('loadingdone', update)
    return () => {
      cancelled = true
      fonts.removeEventListener('loadingdone', update)
    }
  }, [])
  return status
}

/** Resolves once web fonts are ready (immediately where the Font Loading API is missing, e.g. jsdom). */
export function fontsReady(): Promise<void> {
  const fonts = fontSet()
  return fonts ? fonts.ready.then(() => undefined) : Promise.resolve()
}
