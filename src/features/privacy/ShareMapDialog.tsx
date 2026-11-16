// src/features/privacy/ShareMapDialog.tsx — "share a map by link", hard-coded on purpose (plan 50 §6, PLAN D13).
// Settings are saved in the .tou file (undoable, silently) and the link copies; no server exists, and the dialog says so.
import { useEffect, useId, useRef, useState } from 'react'
import { Check, Copy, Info } from 'lucide-react'
import { RadioGroup } from 'radix-ui'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input, Label } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import type { Id, MapShare } from '@/lib/model/types'
import { shortcutLabel } from '@/lib/platform'
import { copyShareLink, shareUrl } from '@/lib/privacy/share'
import { useAppStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { useReturnFocus } from '@/app/useReturnFocus'
import { SHARE_COPY } from '@/features/privacy/copy'

export interface ShareMapDialogProps {
  mapId: Id
  open: boolean
  onOpenChange(open: boolean): void
}

export function ShareMapDialog({ mapId, open, onOpenChange }: ShareMapDialogProps) {
  const map = useAppStore((s) => s.index.maps.find((m) => m.id === mapId))
  const returnFocus = useReturnFocus(open)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" onCloseAutoFocus={returnFocus}>
        {map ? (
          <ShareForm
            key={map.id}
            mapId={map.id}
            name={map.name}
            share={map.share}
            onClose={() => onOpenChange(false)}
          />
        ) : (
          <DialogHeader>
            <DialogTitle>{SHARE_COPY.missing}</DialogTitle>
            <DialogDescription className="sr-only">{SHARE_COPY.missing}</DialogDescription>
          </DialogHeader>
        )}
      </DialogContent>
    </Dialog>
  )
}

function ShareForm(props: { mapId: Id; name: string; share: MapShare | undefined; onClose(): void }) {
  const { mapId, name, share, onClose } = props
  const ids = useId()
  const field = useRef<HTMLInputElement>(null)
  const readOnly = useAppStore((s) => s.readOnly)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'refused'>('idle')
  const enabled = !!share?.enabled
  const url = share && enabled ? shareUrl(mapId, share.token) : ''
  const update = (patch: Partial<Omit<MapShare, 'token'>>) => useAppStore.getState().setMapShare(mapId, patch)

  // The "Copied" tick fades back to the copy icon.
  useEffect(() => {
    if (copyState !== 'copied') return
    const timer = setTimeout(() => setCopyState('idle'), 2000)
    return () => clearTimeout(timer)
  }, [copyState])

  const copy = async () => {
    if (!url) return
    if (await copyShareLink(url)) {
      setCopyState('copied')
      useAppStore.getState().pushToast({ kind: 'success', message: SHARE_COPY.copied })
    } else {
      setCopyState('refused')
      field.current?.focus()
      field.current?.select()
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{SHARE_COPY.title(name)}</DialogTitle>
        <DialogDescription>{SHARE_COPY.description}</DialogDescription>
      </DialogHeader>

      <div className="grid gap-5">
        <div className="flex items-center gap-4 rounded-lg border border-line px-4 py-3">
          <div className="min-w-0 flex-1">
            <Label htmlFor={`${ids}-enable`}>{SHARE_COPY.enable}</Label>
            <p id={`${ids}-enable-hint`} className="text-xs text-ink-muted">
              {SHARE_COPY.enableHint}
            </p>
          </div>
          <Switch
            id={`${ids}-enable`}
            aria-describedby={`${ids}-enable-hint`}
            checked={enabled}
            disabled={readOnly}
            onCheckedChange={(on) => update({ enabled: on })}
          />
        </div>

        <fieldset disabled={!enabled || readOnly} className="grid gap-5 disabled:opacity-60">
          <div className="grid gap-2">
            <p id={`${ids}-audience`} className="text-sm font-bold text-ink">
              {SHARE_COPY.audience}
            </p>
            <RadioGroup.Root
              aria-labelledby={`${ids}-audience`}
              value={share?.audience ?? 'link'}
              onValueChange={(v) => update({ audience: v as MapShare['audience'] })}
              disabled={!enabled || readOnly}
              className="grid grid-cols-2 gap-3"
            >
              <AudienceOption
                value="link"
                label={SHARE_COPY.audienceLink}
                hint={SHARE_COPY.audienceLinkHint}
              />
              <AudienceOption
                value="class"
                label={SHARE_COPY.audienceClass}
                hint={SHARE_COPY.audienceClassHint}
              />
            </RadioGroup.Root>
          </div>

          <div className="flex items-center gap-4">
            <div className="min-w-0 flex-1">
              <Label htmlFor={`${ids}-edit`}>{SHARE_COPY.canEdit}</Label>
              <p id={`${ids}-edit-hint`} className="text-xs text-ink-muted">
                {SHARE_COPY.canEditHint}
              </p>
            </div>
            <Switch
              id={`${ids}-edit`}
              aria-describedby={`${ids}-edit-hint`}
              checked={!!share?.canEdit}
              onCheckedChange={(on) => update({ canEdit: on })}
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`${ids}-link`}>{SHARE_COPY.linkLabel}</Label>
            <div className="flex gap-2">
              <Input
                ref={field}
                id={`${ids}-link`}
                readOnly
                value={url}
                aria-describedby={`${ids}-copy-status`}
                onFocus={(e) => e.currentTarget.select()}
                className="min-w-0 flex-1 bg-mist-50 text-ink-muted"
              />
              <Button variant="secondary" onClick={() => void copy()} disabled={!url}>
                {copyState === 'copied' ? (
                  <Check aria-hidden="true" strokeWidth={2} className="text-success" />
                ) : (
                  <Copy aria-hidden="true" strokeWidth={1.75} />
                )}
                {SHARE_COPY.copy}
              </Button>
            </div>
            <p id={`${ids}-copy-status`} role="status" className="min-h-4 text-xs text-ink-muted">
              {copyState === 'refused' ? SHARE_COPY.copyRefused(shortcutLabel('mod+c')) : ''}
            </p>
          </div>
        </fieldset>

        <p className="flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-ink">
          <Info className="mt-0.5 size-4 shrink-0 text-blue-600" strokeWidth={1.75} aria-hidden="true" />
          {SHARE_COPY.notice}
        </p>
      </div>

      <DialogFooter>
        <Button onClick={onClose}>{SHARE_COPY.done}</Button>
      </DialogFooter>
    </>
  )
}

function AudienceOption({
  value,
  label,
  hint,
}: {
  value: MapShare['audience']
  label: string
  hint: string
}) {
  return (
    <RadioGroup.Item
      value={value}
      className={cn(
        'group flex cursor-pointer items-start gap-3 rounded-lg border border-mist-300 bg-surface p-3 text-left transition-colors',
        'hover:border-mist-400 hover:bg-mist-100 disabled:cursor-not-allowed disabled:hover:bg-surface',
        'data-[state=checked]:border-blue-300 data-[state=checked]:bg-blue-50',
      )}
    >
      <span
        aria-hidden="true"
        className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border border-input bg-surface group-data-[state=checked]:border-blue-600"
      >
        <RadioGroup.Indicator className="size-2 rounded-full bg-blue-600" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-bold text-ink">{label}</span>
        <span className="block text-xs text-ink-muted">{hint}</span>
      </span>
    </RadioGroup.Item>
  )
}
