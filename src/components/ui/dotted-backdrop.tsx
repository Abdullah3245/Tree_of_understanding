import { forwardRef, type ComponentType } from 'react'
import { useReducedMotion } from 'motion/react'
import { cn } from '@/lib/utils'

export interface DottedBackdropProps {
  className?: string
  /** false = static CSS dots only (no canvas, no animation frame loop). */
  animated?: boolean
}

// The subset of React Bits Pro "Flicker" props this wrapper passes (typed here so the app compiles without it).
interface FlickerLike {
  spacing: number
  particleSize: number
  color: string
  glowColor: string
  alpha: number
  overlay: number
  overlayColor: string
  minFrequency: number
  maxFrequency: number
  flickerChance: number
  mouseEffect: boolean
}

// D29: the licensed file is local-only (git-ignored). When it is absent, the static dots always render.
const vendor = import.meta.glob<{ default: ComponentType<FlickerLike> }>('../react-bits/*.tsx', {
  eager: true,
})
const Flicker = vendor['../react-bits/flicker.tsx']?.default

// Canvas colours cannot be CSS variables: Flicker parses `overlayColor` as hex. These are the brand hexes.
const SILVER = '#acbcbf'
const BLUE = '#5289ad'
const MINT = '#f4fcfb'
/** Same pitch as the map's dotted paper (19 px). */
const PITCH = 19
const STATIC_DOTS = {
  backgroundImage: `radial-gradient(circle, ${SILVER} 1.2px, transparent 1.7px)`,
  backgroundSize: `${PITCH}px ${PITCH}px`,
  maskImage: 'radial-gradient(ellipse at center, #000 20%, transparent 78%)',
}

/**
 * Quietly twinkling dotted paper for screens with no working content: lock screen, workspace gate (plan 70 §3).
 * Parent must be `relative` and have a size. Decorative only. Unmount it when the screen closes (never hide it).
 */
export const DottedBackdrop = forwardRef<HTMLDivElement, DottedBackdropProps>(function DottedBackdrop(
  { className, animated = true },
  ref,
) {
  const reduced = useReducedMotion()
  const live = Boolean(Flicker) && animated && !reduced
  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-backdrop={live ? 'animated' : 'static'}
      className={cn('pointer-events-none absolute inset-0 overflow-hidden bg-mint', className)}
    >
      {live && Flicker ? (
        <Flicker
          spacing={PITCH}
          particleSize={1.4}
          color={SILVER}
          glowColor={BLUE}
          alpha={0.9}
          overlay={1}
          overlayColor={MINT}
          minFrequency={0.08}
          maxFrequency={0.3}
          flickerChance={0.35}
          mouseEffect={false}
        />
      ) : (
        <div className="absolute inset-0 opacity-45" style={STATIC_DOTS} />
      )}
    </div>
  )
})
