// src/features/settings/AppearanceSettings.tsx — Settings › Appearance: Light, Dark or Match system. The choice is a
// local preference (IndexedDB, mirrored to localStorage for a flash-free boot; src/lib/theme.ts) and applies at once.
import { useId } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { FieldHint } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import type { ThemePreference } from '@/lib/model/types'
import { useAppStore } from '@/lib/store'
import { useResolvedTheme } from '@/lib/theme'
import { SETTINGS_COPY } from '@/features/privacy/copy'

const COPY = SETTINGS_COPY.appearance
const OPTIONS = [
  { value: 'light', label: COPY.light, icon: Sun },
  { value: 'dark', label: COPY.dark, icon: Moon },
  { value: 'system', label: COPY.system, icon: Monitor },
] as const

export function AppearanceSettings() {
  const ids = useId()
  const theme = useAppStore((s) => s.prefs.theme)
  const resolved = useResolvedTheme()
  return (
    <div className="grid gap-2 border-t border-line py-5">
      <span id={`${ids}-label`} className="text-sm font-bold text-ink">
        {COPY.label}
      </span>
      <Segmented<ThemePreference>
        aria-label={COPY.label}
        aria-describedby={`${ids}-hint`}
        value={theme}
        onValueChange={(value) => useAppStore.getState().setPrefs({ theme: value })}
        options={OPTIONS}
        className="w-fit"
      />
      <FieldHint id={`${ids}-hint`}>
        {theme === 'system' ? COPY.systemHint(resolved) : COPY.fixedHint}
      </FieldHint>
    </div>
  )
}
