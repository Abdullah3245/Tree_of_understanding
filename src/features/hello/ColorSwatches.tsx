// Hello styles §1 Colour (R2): the five brand colours with navy and white text on each and the live WCAG contrast,
// then the two derived ramps and every text pair the app uses.
import { contrastRatio, formatRatio, wcagGrade, type WcagGrade } from '@/lib/color'
import { cn } from '@/lib/utils'
import { BLUE_RAMP, BRAND_COLOURS, MIST_RAMP, SAMPLE_INKS, TEXT_PAIRS, type RampStep } from './palette'

function GradeBadge({ grade, className }: { grade: WcagGrade; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center rounded-sm px-1.5 text-xs leading-none font-bold whitespace-nowrap',
        grade === 'Fail' ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success',
        className,
      )}
    >
      {grade}
    </span>
  )
}

/** The ratio and its grade in one chip with its own background, so the number stays legible on every swatch, also
 *  where the sample text itself fails (that failure is what the sample demonstrates). */
function RatioChip({ ratio }: { ratio: number }) {
  const grade = wcagGrade(ratio)
  return (
    <span className="inline-flex h-5 shrink-0 items-stretch overflow-hidden rounded-sm text-xs leading-none font-bold whitespace-nowrap shadow-xs">
      <span className="flex items-center bg-white px-1.5 text-navy tabular-nums">{formatRatio(ratio)}</span>
      <span
        className={cn(
          'flex items-center px-1.5',
          grade === 'Fail' ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success',
        )}
      >
        {grade}
      </span>
    </span>
  )
}

export function BrandSwatches() {
  return (
    <ul className="grid grid-cols-[repeat(auto-fit,minmax(176px,1fr))] gap-4" aria-label="Brand colours">
      {BRAND_COLOURS.map((colour) => (
        <li
          key={colour.hex}
          data-swatch={colour.hex}
          className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-xs"
        >
          <div
            className={cn(
              'flex h-36 flex-col justify-end gap-3 p-3',
              colour.swatch,
              colour.name === 'Mint' && 'border-b border-mist-200',
            )}
          >
            {SAMPLE_INKS.map((ink) => {
              const ratio = contrastRatio(ink.hex, colour.hex)
              const grade = wcagGrade(ratio)
              return (
                <p
                  key={ink.id}
                  data-sample={ink.id}
                  data-ratio={ratio.toFixed(2)}
                  aria-label={`${ink.label}: ${formatRatio(ratio)}, ${grade}`}
                  className="flex flex-col items-start gap-1"
                >
                  <span className={cn('text-base font-bold whitespace-nowrap', ink.className)}>
                    {ink.label}
                  </span>
                  <RatioChip ratio={ratio} />
                </p>
              )
            })}
          </div>
          <div className="flex flex-1 flex-col gap-1 p-3">
            <p className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-bold">{colour.name}</span>
              <code className="text-xs text-ink-muted tabular-nums">{colour.hex}</code>
            </p>
            <p className="text-xs text-ink-muted">{colour.role}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

function Ramp({ label, steps }: { label: string; steps: readonly RampStep[] }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-bold">{label}</h3>
      <ul className="flex flex-wrap gap-2" aria-label={`${label} ramp`}>
        {steps.map((step) => (
          <li
            key={step.token}
            className="flex flex-col items-center gap-1"
            title={`${step.token}: ${step.hex}`}
          >
            <span
              className={cn('block h-8 w-12 rounded-sm border border-navy/10', step.className)}
              aria-hidden="true"
            />
            <span className="text-xs text-ink-muted tabular-nums">{step.step}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Ramps() {
  return (
    <div className="flex flex-wrap gap-x-12 gap-y-6">
      <Ramp label="Mist" steps={MIST_RAMP} />
      <Ramp label="Blue" steps={BLUE_RAMP} />
    </div>
  )
}

export function TextPairsTable() {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Text colour pairs used in the app and their contrast</caption>
        <thead className="bg-muted text-xs text-ink-muted">
          <tr>
            <th scope="col" className="h-9 px-4 font-bold">
              Sample
            </th>
            <th scope="col" className="px-4 font-bold">
              Text on background
            </th>
            <th scope="col" className="px-4 font-bold">
              Used for
            </th>
            <th scope="col" className="px-4 text-right font-bold">
              Contrast
            </th>
          </tr>
        </thead>
        <tbody>
          {TEXT_PAIRS.map((pair) => {
            const ratio = contrastRatio(pair.textHex, pair.bgHex)
            return (
              <tr
                key={`${pair.text}-${pair.bg}`}
                className="border-t border-line"
                data-pair-ratio={ratio.toFixed(2)}
              >
                <td className="px-4 py-2">
                  <span
                    className={cn(
                      'inline-flex h-7 items-center rounded-sm border border-navy/10 px-2.5 text-sm font-bold',
                      pair.textClass,
                      pair.bgClass,
                    )}
                  >
                    Aa
                  </span>
                </td>
                <td className="px-4 py-2">
                  {pair.text} on {pair.bg}
                </td>
                <td className="px-4 py-2 text-ink-muted">{pair.where}</td>
                <td className="px-4 py-2">
                  <span className="flex items-center justify-end gap-2">
                    <span className="tabular-nums">{formatRatio(ratio)}</span>
                    <GradeBadge grade={wcagGrade(ratio)} className="w-12 justify-center" />
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
