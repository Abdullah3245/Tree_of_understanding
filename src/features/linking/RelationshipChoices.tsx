// src/features/linking/RelationshipChoices.tsx — the seven relationship choices (six standard labels + "Custom label")
// as compact chips over a native radio group: arrow keys move, Space selects, one focus outline on the chip (never two
// rings). Chips wrap in two or three short rows so the popover stays short enough to sit beside its anchor.
import { forwardRef, useId } from 'react'
import { CharCount, Input } from '@/components/ui/input'
import { LINKING } from '@/lib/copy'
import { MAX_LABEL_LENGTH, RELATION_LABELS } from '@/lib/model/types'
import { CUSTOM, type Choice } from './relationship'
import { cn } from '@/lib/utils'

export interface RelationshipChoicesProps {
  value: Choice
  onValueChange(value: Choice): void
  custom: string
  onCustomChange(value: string): void
  /** Shown as an error under the custom field after a submit attempt. */
  customError?: string | null
  legend?: string
}

const CHIP =
  'relative inline-flex h-8 cursor-pointer items-center gap-2 rounded-full border pr-3.5 pl-2.5 text-sm ' +
  'transition-colors duration-150 ease-out select-none ' +
  'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus'

export const RelationshipChoices = forwardRef<HTMLInputElement, RelationshipChoicesProps>(
  function RelationshipChoices(
    { value, onValueChange, custom, onCustomChange, customError, legend = 'Relationship' },
    checkedRef,
  ) {
    const name = useId()
    const inputId = useId()
    const errorId = useId()
    const options: Array<{ value: Choice; label: string }> = [
      ...RELATION_LABELS.map((l) => ({ value: l, label: l })),
      { value: CUSTOM, label: LINKING.customLabel },
    ]
    return (
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-xs font-bold text-ink-muted">{legend}</legend>
        <div className="flex flex-wrap gap-1.5">
          {options.map((o) => {
            const checked = value === o.value
            return (
              <label
                key={o.value}
                className={cn(
                  CHIP,
                  checked
                    ? 'border-blue-300 bg-blue-100 text-blue-800'
                    : 'border-mist-300 bg-surface text-ink hover:border-mist-400 hover:bg-mist-100',
                  o.value === CUSTOM && !checked && 'border-dashed',
                )}
              >
                <input
                  ref={checked ? checkedRef : undefined}
                  type="radio"
                  name={name}
                  value={o.value}
                  checked={checked}
                  onChange={() => onValueChange(o.value)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex size-3.5 shrink-0 items-center justify-center rounded-full border transition-colors',
                    checked ? 'border-blue-600 bg-surface' : 'border-mist-600 bg-surface',
                  )}
                >
                  <span
                    className={cn(
                      'size-1.5 rounded-full bg-blue-600 transition-transform duration-150 ease-out',
                      checked ? 'scale-100' : 'scale-0',
                    )}
                  />
                </span>
                <span className="whitespace-nowrap">{o.label}</span>
              </label>
            )
          })}
        </div>
        {value === CUSTOM && (
          <div className="mt-1 flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor={inputId} className="text-xs font-bold text-ink">
                Your relationship label
              </label>
              <CharCount value={custom} max={MAX_LABEL_LENGTH} />
            </div>
            <Input
              id={inputId}
              autoFocus
              value={custom}
              maxLength={MAX_LABEL_LENGTH * 2}
              placeholder={LINKING.customPlaceholder}
              onChange={(e) => onCustomChange(e.target.value)}
              aria-invalid={customError ? true : undefined}
              aria-describedby={customError ? errorId : undefined}
            />
            {customError && (
              <p id={errorId} className="text-xs text-danger">
                {customError}
              </p>
            )}
          </div>
        )}
      </fieldset>
    )
  },
)
