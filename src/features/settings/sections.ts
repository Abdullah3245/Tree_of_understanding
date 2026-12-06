// src/features/settings/sections.ts — the Settings sections, in page order (PLAN D13: plan 50's six + workspace and
// keyboard from plan 60 §6.7). The id is the `:section` route param: #/settings/<id>.
import { SETTINGS_COPY } from '@/features/privacy/copy'

export const SETTINGS_SECTION_IDS = [
  'profile',
  'appearance',
  'workspace',
  'demo',
  'lock',
  'network',
  'sync',
  'data',
  'keyboard',
] as const
export type SettingsSection = (typeof SETTINGS_SECTION_IDS)[number]

export interface SettingsSectionMeta {
  id: SettingsSection
  nav: string
  heading: string
  lede?: string
}

export const SETTINGS_SECTIONS: readonly SettingsSectionMeta[] = SETTINGS_SECTION_IDS.map((id) => {
  const copy: { nav: string; heading: string; lede?: string } = SETTINGS_COPY[id]
  return { id, nav: copy.nav, heading: copy.heading, lede: copy.lede }
})

export function isSettingsSection(value: string | undefined): value is SettingsSection {
  return (SETTINGS_SECTION_IDS as readonly string[]).includes(value ?? '')
}

/** DOM id of a section (prefixed, so `#lock` or `#data` never collide with another screen's ids). */
export const sectionDomId = (id: SettingsSection): string => `settings-${id}`
