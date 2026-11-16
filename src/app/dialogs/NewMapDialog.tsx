// src/app/dialogs/NewMapDialog.tsx — plan 60 §6.10: name (required, ≤ 40) and an optional description (≤ 160).
// Validation runs on blur and on submit, never per keystroke. "Create map" → createMap → the new map.
import * as React from 'react'
import { ArrowRight } from 'lucide-react'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { CharCount, FieldError, Input, Label, Textarea } from '@/components/ui/input'
import type { ShellDialogProps } from '@/app/dialogs/HelpDialog'
import { useReturnFocus } from '@/app/useReturnFocus'
import { useAppStore } from '@/lib/store'
import { actions } from '@/lib/store/hooks'

export const MAP_NAME_MAX = 40
export const MAP_DESCRIPTION_MAX = 160
const NAME_REQUIRED = 'Give your map a name.'

export function NewMapDialog({ open, onOpenChange }: ShellDialogProps) {
  // After "Create map" the trigger's page is gone: focus goes to the new map's heading instead.
  const created = React.useRef(false)
  const returnFocus = useReturnFocus(open, () => {
    if (!created.current) return null
    created.current = false
    const heading = document.querySelector<HTMLElement>('main h1')
    if (heading && !heading.hasAttribute('tabindex')) heading.tabIndex = -1
    return heading
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm" onCloseAutoFocus={returnFocus}>
        {/* Content unmounts when closed, so every opening starts with an empty form. */}
        <NewMapForm
          onDone={() => onOpenChange(false)}
          onCreated={() => {
            created.current = true
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

function NewMapForm({ onDone, onCreated }: { onDone(): void; onCreated(): void }) {
  const navigate = useNavigate()
  const readOnly = useAppStore((s) => s.readOnly)
  const [name, setName] = React.useState('')
  const [description, setDescription] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const id = React.useId()

  const validate = (value: string) => (value.trim() ? null : NAME_REQUIRED)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const problem = validate(name)
    setError(problem)
    if (problem) {
      document.getElementById(`${id}-name`)?.focus()
      return
    }
    const mapId = actions().createMap({ name: name.trim(), description: description.trim() || undefined })
    if (!mapId) return
    onCreated()
    onDone()
    navigate(`/map/${encodeURIComponent(mapId)}`)
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      <DialogHeader>
        <DialogTitle>Make space for a new subject.</DialogTitle>
        <DialogDescription>Collect a subject’s concepts in one connected space.</DialogDescription>
      </DialogHeader>

      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-name`}>Map name</Label>
        <Input
          id={`${id}-name`}
          value={name}
          maxLength={MAP_NAME_MAX}
          placeholder="e.g. Discrete Mathematics"
          autoComplete="off"
          required
          aria-required="true"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-name-error` : undefined}
          onChange={(e) => {
            setName(e.target.value)
            if (error && e.target.value.trim()) setError(null)
          }}
          onBlur={() => name !== '' && setError(validate(name))}
        />
        {error && <FieldError id={`${id}-name-error`}>{error}</FieldError>}
      </div>

      <div className="grid gap-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <Label htmlFor={`${id}-description`}>
            Description <span className="font-normal text-ink-muted">optional</span>
          </Label>
          <CharCount value={description} max={MAP_DESCRIPTION_MAX} />
        </div>
        <Textarea
          id={`${id}-description`}
          value={description}
          maxLength={MAP_DESCRIPTION_MAX}
          placeholder="What will this map help you understand?"
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={readOnly}>
          Create map
          <ArrowRight aria-hidden="true" strokeWidth={1.75} />
        </Button>
      </DialogFooter>
    </form>
  )
}
