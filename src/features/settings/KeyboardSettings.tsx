// src/features/settings/KeyboardSettings.tsx — Settings › Keyboard shortcuts (plan 60 §6.7 "Keyboard"). Every shortcut
// the app binds, with the platform's own key names (⌘ on macOS, Ctrl elsewhere).
import { Fragment } from 'react'
import { Kbd } from '@/components/ui/kbd'
import { SETTINGS_COPY, SHORTCUTS } from '@/features/privacy/copy'

const COPY = SETTINGS_COPY.keyboard

export function KeyboardSettings() {
  return (
    <div className="grid gap-6 border-t border-line pt-5">
      <ShortcutTable caption={COPY.everywhere} rows={SHORTCUTS.everywhere} />
      <ShortcutTable caption={COPY.map} rows={SHORTCUTS.map} />
    </div>
  )
}

function ShortcutTable({
  caption,
  rows,
}: {
  caption: string
  rows: ReadonlyArray<{ label: string; keys: string[] }>
}) {
  return (
    <table className="w-full text-left text-sm">
      <caption className="pb-2 text-left text-xs font-bold text-ink-muted">{caption}</caption>
      <thead className="sr-only">
        <tr>
          <th scope="col">{COPY.action}</th>
          <th scope="col">{COPY.keys}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line border-y border-line">
        {rows.map((row) => (
          <tr key={row.label}>
            <th scope="row" className="py-2.5 pr-6 font-normal text-ink">
              {row.label}
            </th>
            <td className="py-2.5">
              <span className="flex flex-wrap items-center justify-end gap-1.5">
                {row.keys.map((keys, i) => (
                  <Fragment key={keys}>
                    {i > 0 && (
                      <span className="text-xs text-ink-muted" aria-hidden="true">
                        /
                      </span>
                    )}
                    <Kbd keys={keys} />
                  </Fragment>
                ))}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
