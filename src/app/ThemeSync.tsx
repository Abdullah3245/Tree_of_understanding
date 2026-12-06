// src/app/ThemeSync.tsx — keeps <html> in step with the appearance preference (Settings › Appearance, ⌘K) and, while
// it is "system", with the OS light/dark setting. main.tsx already applied the stored choice before the first paint.
import { useEffect } from 'react'
import { useAppStore } from '@/lib/store'
import { applyTheme, watchSystemTheme } from '@/lib/theme'

export function ThemeSync() {
  const theme = useAppStore((s) => s.prefs.theme)
  useEffect(() => {
    applyTheme(theme)
    if (theme !== 'system') return
    return watchSystemTheme(() => applyTheme('system'))
  }, [theme])
  return null
}
