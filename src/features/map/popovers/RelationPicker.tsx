// src/features/map/popovers/RelationPicker.tsx — the relationship radio tiles shared by the edge editor and the connect
// popover: the six standard labels plus "Custom label" with a 60-character field (plan 60 §6.2), as compact chips.
import { useId } from 'react'
import { CharCount, Input } from '@/components/ui/input'
import { MAX_LABEL_LENGTH, RELATION_LABELS } from '@/lib/model/types'
import { cn } from '@/lib/utils'
import { MAP_TEXT } from '@/features/map/strings'
import { CUSTOM, type RelationValue } from '@/features/map/popovers/relation'

// Same chip vocabulary as the link popover's RelationshipChoices: one weight in both states, so nothing reflows.
const TILE =
  'relative inline-flex h-8 cursor-pointer items-center gap-2 rounded-full border border-mist-300 bg-surface pr-3.5 pl-2.5 text-sm whitespace-nowrap text-ink transition-colors duration-150 ease-out select-none hover:border-mist-400 hover:bg-mist-100 has-[:checked]:border-blue-300 has-[:checked]:bg-blue-100 has-[:checked]:text-blue-800 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus'

export function RelationPicker({
  value,
  onChange,
  onSubmit,
}: {
  value: RelationValue
  onChange(v: RelationValue): void
  onSubmit?(): void
}) {
  const name = useId()
  const customId = useId()
  const options = [...RELATION_LABELS, CUSTOM]
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-xs font-bold text-ink-muted">{MAP_TEXT.relationship}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const checked = value.choice === o
          return (
            <label key={o} className={cn(TILE, o === CUSTOM && !checked && 'border-dashed')}>
              <input
                type="radio"
                name={name}
                value={o}
                checked={checked}
                onChange={() => onChange({ ...value, choice: o })}
                className="peer sr-only"
              />
              <span
                className={cn(
                  'flex size-3.5 shrink-0 items-center justify-center rounded-full border transition-colors',
                  checked ? 'border-blue-600' : 'border-mist-500',
                )}
                aria-hidden="true"
              >
                {checked && <span className="size-1.5 rounded-full bg-blue-600" />}
              </span>
              {o === CUSTOM ? MAP_TEXT.customLabel : o}
            </label>
          )
        })}
      </div>
      {value.choice === CUSTOM && (
        <div className="mt-2 flex flex-col gap-1">
          <label htmlFor={customId} className="sr-only">
            {MAP_TEXT.customLabel}
          </label>
          <Input
            id={customId}
            autoFocus
            value={value.custom}
            maxLength={MAX_LABEL_LENGTH}
            placeholder={MAP_TEXT.customPlaceholder}
            onChange={(e) => onChange({ ...value, custom: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && onSubmit) {
                e.preventDefault()
                onSubmit()
              }
            }}
          />
          <CharCount value={value.custom} max={MAX_LABEL_LENGTH} className="self-end" />
        </div>
      )}
    </fieldset>
  )
}
