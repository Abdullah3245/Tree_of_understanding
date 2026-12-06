import { forwardRef, type ComponentType } from 'react'
import { useReducedMotion } from 'motion/react'
import { useResolvedTheme, type ResolvedTheme } from '@/lib/theme'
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

// Canvas colours cannot be CSS variables: Flicker parses `overlayColor` as hex. Light uses the brand hexes; dark uses
// the dark theme's page colour (src/styles/index.css `.dark`) with dimmer dots.
const COLORS: Record<ResolvedTheme, { dot: string; glow: string; paper: string }> = {
  light: { dot: '#acbcbf', glow: '#5289ad', paper: '#f4fcfb' },
  dark: { dot: '#3d5a6b', glow: '#73a7ca', paper: '#0f1d26' },
}
/** Same pitch as the map's dotted paper (19 px). */
const PITCH = 19
const staticDots = (dot: string) => ({
  backgroundImage: `radial-gradient(circle, ${dot} 1.2px, transparent 1.7px)`,
  backgroundSize: `${PITCH}px ${PITCH}px`,
  maskImage: 'radial-gradient(ellipse at center, #000 20%, transparent 78%)',
})

/**
 * Quietly twinkling dotted paper for screens with no working content: lock screen, workspace gate (plan 70 §3).
 * Parent must be `relative` and have a size. Decorative only. Unmount it when the screen closes (never hide it).
 */
export const DottedBackdrop = forwardRef<HTMLDivElement, DottedBackdropProps>(function DottedBackdrop(
  { className, animated = true },
  ref,
) {
  const reduced = useReducedMotion()
  const theme = useResolvedTheme()
  const colors = COLORS[theme]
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
          key={theme} // the canvas reads its colours once; a new theme starts a fresh one
          spacing={PITCH}
          particleSize={1.4}
          color={colors.dot}
          glowColor={colors.glow}
          alpha={0.9}
          overlay={1}
          overlayColor={colors.paper}
          minFrequency={0.08}
          maxFrequency={0.3}
          flickerChance={0.35}
          mouseEffect={false}
        />
      ) : (
        <div className="absolute inset-0 opacity-45" style={staticDots(colors.dot)} />
      )}
    </div>
  )
})
