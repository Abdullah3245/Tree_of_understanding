// src/features/settings/ProfileSettings.tsx — Settings › Your workspace (plan 50 §5 "Profile", plan 60 §6.7).
// The name saves on blur or Enter. In Demo mode the field is read-only and shows "Demo Student".
import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import { CircleCheck } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { FieldHint, Input } from '@/components/ui/input'
import { MAX_NAME_LENGTH } from '@/lib/model/types'
import { identityOf } from '@/lib/privacy/demo'
import { useAppStore } from '@/lib/store'
import { useView } from '@/lib/store/hooks'
import { SETTINGS_COPY } from '@/features/privacy/copy'

const COPY = SETTINGS_COPY.profile

export function ProfileSettings() {
  const ids = useId()
  const view = useView()
  const identity = identityOf(view)
  const source = useAppStore((s) => s.source)
  const studentName = useAppStore((s) => s.prefs.studentName)

  return (
    <div className="flex items-start gap-5 border-t border-line py-5">
      <Avatar name={identity.name} size={40} className="mt-6" />
      <div className="grid min-w-0 flex-1 gap-1.5">
        <label htmlFor={`${ids}-name`} className="text-sm font-bold text-ink">
          {COPY.nameLabel}
        </label>
        {view.demo ? (
          <>
            <Input
              id={`${ids}-name`}
              value={identity.name}
              readOnly
              aria-describedby={`${ids}-hint`}
              className="max-w-sm bg-mist-100 text-ink-muted"
            />
            <FieldHint id={`${ids}-hint`}>{COPY.demoHint}</FieldHint>
          </>
        ) : (
          <NameField id={`${ids}-name`} hintId={`${ids}-hint`} stored={studentName} />
        )}
        <div className="mt-3 grid gap-0.5 text-sm text-ink-muted">
          <p>{COPY.scope}</p>
          <p data-workspace-source={source.kind}>{COPY.source(source.name, source.kind)}</p>
        </div>
      </div>
    </div>
  )
}

function NameField({ id, hintId, stored }: { id: string; hintId: string; stored: string }) {
  const [draft, setDraft] = useState(stored)
  const [saved, setSaved] = useState(false)
  // A name changed elsewhere (another tab, Erase) replaces the draft.
  const [seen, setSeen] = useState(stored)
  if (stored !== seen) {
    setSeen(stored)
    setDraft(stored)
  }

  useEffect(() => {
    if (!saved) return
    const timer = setTimeout(() => setSaved(false), 2400)
    return () => clearTimeout(timer)
  }, [saved])

  const save = () => {
    const name = draft.trim().slice(0, MAX_NAME_LENGTH)
    if (!name) return setDraft(stored) // an empty name is never saved
    if (name !== draft) setDraft(name)
    if (name === stored) return
    useAppStore.getState().setPrefs({ studentName: name })
    setSaved(true)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      save()
    }
    if (e.key === 'Escape' && draft !== stored) {
      e.preventDefault()
      setDraft(stored)
    }
  }

  return (
    <>
      <Input
        id={id}
        value={draft}
        maxLength={MAX_NAME_LENGTH}
        autoComplete="name"
        aria-describedby={hintId}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={onKeyDown}
        className="max-w-sm"
      />
      <FieldHint id={hintId} className="flex items-center gap-1.5" aria-live="polite">
        {saved ? (
          <>
            <CircleCheck className="size-3.5 text-success" strokeWidth={2} aria-hidden="true" />
            {COPY.saved}
          </>
        ) : (
          COPY.nameHint
        )}
      </FieldHint>
    </>
  )
}
