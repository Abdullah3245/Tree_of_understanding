import { forwardRef, type ComponentType } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { cn } from '@/lib/utils'

export interface RevealTextProps {
  /** Plain text. Changing it replays the entrance. */
  text: string
  as?: 'h1' | 'h2' | 'h3' | 'p'
  /** Lets a dialog or region point aria-labelledby at the heading. */
  id?: string
  className?: string
  /** Milliseconds between words. */
  stagger?: number
  /**
   * Horizontal alignment of the words. The vendor component lays words out in a flex row, which ignores text-align, so
   * a centred heading says so here (the Motion fallback is inline and follows text-align either way).
   */
  align?: 'start' | 'center'
}

// The subset of React Bits Pro "Staggered Text" props this wrapper passes (typed here so the app compiles without it).
interface StaggeredTextLike {
  text: string
  as: 'span'
  segmentBy: 'words'
  delay: number
  duration: number
  easing: [number, number, number, number]
  blur: boolean
  from: { opacity: number; y: number }
  to: { opacity: number; y: number }
  className?: string
}

// D29: the licensed file is local-only (git-ignored). When it is absent, the Motion fallback below renders instead.
const vendor = import.meta.glob<{ default: ComponentType<StaggeredTextLike> }>('../react-bits/*.tsx', {
  eager: true,
})
const StaggeredText = vendor['../react-bits/staggered-text.tsx']?.default

// Module constants: StaggeredText memoises on the identity of `from` / `to`.
const FROM = { opacity: 0, y: 10 }
const TO = { opacity: 1, y: 0 }
const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1]
/** Words keep their spacing inside inline-block spans (as the vendor component does). */
const NBSP = '\u00A0'

/**
 * Page-title entrance (plan 70 §3). The real text is the visually hidden span, so the accessible name, find-in-page
 * and test queries see one normal string; the animated copy (words separated by non-breaking spaces) is aria-hidden.
 * Under prefers-reduced-motion the heading is plain text from the first frame (no word-by-word fade).
 */
export const RevealText = forwardRef<HTMLHeadingElement & HTMLParagraphElement, RevealTextProps>(
  function RevealText({ text, as: Tag = 'h1', id, className, stagger = 45, align = 'start' }, ref) {
    const reduced = useReducedMotion()
    if (reduced) {
      return (
        <Tag ref={ref} id={id} className={cn('relative', className)} data-reveal="static">
          {text}
        </Tag>
      )
    }
    return (
      <Tag ref={ref} id={id} className={cn('relative', className)}>
        <span className="sr-only">{text}</span>
        <span aria-hidden="true" data-reveal={StaggeredText ? 'vendor' : 'fallback'}>
          {StaggeredText ? (
            <StaggeredText
              key={text}
              as="span"
              text={text}
              segmentBy="words"
              delay={stagger}
              duration={0.45}
              easing={EASE}
              blur={false}
              from={FROM}
              to={TO}
              className={align === 'center' ? 'justify-center' : undefined}
            />
          ) : (
            <span key={text}>
              {text
                .split(/\s+/)
                .filter(Boolean)
                .map((word, i) => (
                  <motion.span
                    key={i}
                    className="inline-block"
                    initial={FROM}
                    animate={TO}
                    transition={{ duration: 0.45, delay: (i * stagger) / 1000, ease: EASE }}
                  >
                    {word}
                    {NBSP}
                  </motion.span>
                ))}
            </span>
          )}
        </span>
      </Tag>
    )
  },
)
