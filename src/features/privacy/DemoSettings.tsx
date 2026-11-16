// src/features/privacy/DemoSettings.tsx — Settings › Demo mode (plan 50 §5). The switch, the counts every screen
// agrees on, and (only while Demo mode is off) the files marked private plus the notes the app thinks are personal.
import { useId, type ReactNode } from 'react'
import { Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FileIcon } from '@/components/ui/file-icon'
import { splitPath } from '@/lib/model/paths'
import type { FileEntry } from '@/lib/model/types'
import { markFiles } from '@/lib/privacy/actions'
import { demoSummary, suggestNotes } from '@/lib/privacy/demo'
import { useAppStore } from '@/lib/store'
import { useView } from '@/lib/store/hooks'
import { DEMO_COPY } from '@/features/privacy/copy'
import { DemoModeSwitch } from '@/features/privacy/DemoModeSwitch'
import { SettingNote, SettingRow } from '@/features/privacy/SettingRow'

const LIST_LIMIT = 50

export function DemoSettings() {
  const ids = useId()
  const view = useView()
  const readOnly = useAppStore((s) => s.readOnly)
  const summary = demoSummary(view)
  const privateFiles = view.demo ? [] : view.files.filter((f) => f.private)
  // The notes the summary counts, so each one can be found and unmarked (not only the suggestions below).
  const noteFiles = view.demo ? [] : view.files.filter((f) => f.note)
  const suggestions = view.demo ? [] : suggestNotes(view)

  return (
    <div data-demo-settings={summary.on ? 'on' : 'off'}>
      <SettingRow
        label={DEMO_COPY.switchLabel}
        htmlFor={`${ids}-switch`}
        hint={DEMO_COPY.switchHint}
        hintId={`${ids}-hint`}
        control={<DemoModeSwitch id={`${ids}-switch`} aria-describedby={`${ids}-hint`} />}
      >
        <p className="text-xs font-bold text-mist-800 tabular-nums" data-demo-summary="">
          {DEMO_COPY.summary(summary.privateCount, summary.noteCount)}
        </p>
      </SettingRow>

      {view.demo ? (
        <SettingNote>{DEMO_COPY.hiddenWhileOn}</SettingNote>
      ) : (
        <>
          <SettingRow label={DEMO_COPY.privateTitle}>
            {privateFiles.length === 0 ? (
              <p className="text-sm text-ink-muted">{DEMO_COPY.privateEmpty}</p>
            ) : (
              <FileList
                files={privateFiles}
                action={(f) => (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={readOnly}
                    aria-label={DEMO_COPY.unmarkLabel(f.name)}
                    onClick={() => markFiles([f.path], 'private', false)}
                  >
                    {DEMO_COPY.unmark}
                  </Button>
                )}
              />
            )}
          </SettingRow>

          <SettingRow label={DEMO_COPY.notesMarkedTitle(noteFiles.length)} hint={DEMO_COPY.notesMarkedHint}>
            {noteFiles.length === 0 ? (
              <p className="text-sm text-ink-muted">{DEMO_COPY.notesMarkedEmpty}</p>
            ) : (
              <FileList
                files={noteFiles}
                action={(f) => (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={readOnly}
                    aria-label={DEMO_COPY.unmarkNoteLabel(f.name)}
                    onClick={() => markFiles([f.path], 'note', false)}
                  >
                    {DEMO_COPY.unmark}
                  </Button>
                )}
              />
            )}
          </SettingRow>

          {suggestions.length > 0 && (
            <SettingRow
              label={DEMO_COPY.notesTitle(suggestions.length)}
              hint={DEMO_COPY.notesHint}
              control={
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={readOnly}
                  onClick={() =>
                    markFiles(
                      suggestions.map((f) => f.path),
                      'note',
                      true,
                    )
                  }
                >
                  {DEMO_COPY.markAll}
                </Button>
              }
            >
              <FileList
                files={suggestions}
                action={(f) => (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={readOnly}
                    aria-label={DEMO_COPY.markNoteLabel(f.name)}
                    onClick={() => markFiles([f.path], 'note', true)}
                  >
                    {DEMO_COPY.markNote}
                  </Button>
                )}
              />
            </SettingRow>
          )}
        </>
      )}

      <SettingNote
        icon={<Info className="mt-0.5 size-4 shrink-0 text-blue-600" strokeWidth={1.75} aria-hidden="true" />}
      >
        {DEMO_COPY.notice}
      </SettingNote>
    </div>
  )
}

function FileList({ files, action }: { files: FileEntry[]; action(file: FileEntry): ReactNode }) {
  const shown = files.slice(0, LIST_LIMIT)
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
      {shown.map((f) => (
        <li key={f.path} className="flex items-center gap-3 px-3 py-2">
          <FileIcon kind={f.kind} size={28} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-ink">{f.name}</p>
            <p className="truncate text-xs text-ink-muted">{splitPath(f.path).dir || '/'}</p>
          </div>
          {action(f)}
        </li>
      ))}
      {files.length > shown.length && (
        <li className="px-3 py-2 text-xs text-ink-muted">And {files.length - shown.length} more</li>
      )}
    </ul>
  )
}
