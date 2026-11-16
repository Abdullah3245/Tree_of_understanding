import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type ComponentType,
  type ReactNode,
  type Ref,
} from 'react'
import { useInView, useReducedMotion } from 'motion/react'
import { cn } from '@/lib/utils'

export interface ProofLineProps {
  /** The whole sentence. Changing it replays the highlight. */
  text: string
  /** Exact substring of `text` to mark, e.g. "No copies created." */
  highlight: string
  className?: string
}

// The subset of React Bits Pro "Blur Highlight" props this wrapper passes (typed here so the app compiles without it).
interface BlurHighlightHandle {
  trigger(): void
}
interface BlurHighlightLike {
  ref?: Ref<BlurHighlightHandle>
  children: ReactNode
  className?: string
  highlightedBits: string[]
  highlightColor: string
  highlightClassName: string
  blurAmount: number
  inactiveOpacity: number
  blurDuration: number
  highlightDelay: number
  highlightDuration: number
  highlightDirection: 'left'
  viewportOptions: { once: boolean; amount: number }
}

// D29: the licensed file is local-only (git-ignored). When it is absent, the static <mark> branch always renders.
const vendor = import.meta.glob<{ default: ComponentType<BlurHighlightLike> }>('../react-bits/*.tsx', {
  eager: true,
})
const BlurHighlight = vendor['../react-bits/blur-highlight.tsx']?.default

const VIEWPORT = { once: true, amount: 0.6 }
// The phrase is set in bold ink and underlined in blue-400: a full-height tint read as text left selected by accident
// (it is nearly the ::selection colour). The animated branch draws the same 2 px line left to right.
const MARK = 'bg-transparent font-bold text-ink'
// BlurHighlight paints `linear-gradient(<colour>, <colour>)` and sweeps its width. Passing colour STOPS instead of a
// colour turns that into a 2 px line along the bottom of the phrase: transparent above 100% − 2px, blue-400 below.
const UNDERLINE = 'transparent calc(100% - 2px), var(--color-blue-400) calc(100% - 2px)'

/**
 * One-sentence "proof" line (plan 70 §3). memo is load-bearing: BlurHighlight declares its highlight wrapper inside
 * render, so every re-render restarts the sweep. With primitive props and memo it re-renders only when the text changes.
 * Renders a block-level span: place it inside a <p>.
 */
export const ProofLine = memo(
  forwardRef<HTMLSpanElement, ProofLineProps>(function ProofLine({ text, highlight, className }, ref) {
    const reduced = useReducedMotion()
    const bits = useMemo(() => [highlight], [highlight])
    const at = highlight ? text.indexOf(highlight) : -1
    // BlurHighlight only activates inside a viewport shrunk by 20 % on every side (its own `margin: '-20%'`), so a line
    // in the top or bottom fifth of the screen (e.g. the file panel footer) would stay invisible. We watch the line
    // with the plain viewport and fire its imperative trigger() instead.
    const box = useRef<HTMLSpanElement | null>(null)
    const handle = useRef<BlurHighlightHandle>(null)
    const seen = useInView(box, VIEWPORT)
    // The animated branch needs its own ref for useInView; hand the same node to the caller's ref.
    const setBox = useCallback(
      (node: HTMLSpanElement | null) => {
        box.current = node
        if (typeof ref === 'function') ref(node)
        else if (ref) ref.current = node
      },
      [ref],
    )
    useEffect(() => {
      if (seen) handle.current?.trigger()
    }, [seen, text])

    if (!BlurHighlight || reduced || at === -1) {
      return (
        <span ref={ref} className={cn('block', className)} data-proof="static">
          {at === -1 ? (
            text
          ) : (
            <>
              {text.slice(0, at)}
              <mark className={cn(MARK, 'underline decoration-blue-400 decoration-2 underline-offset-[5px]')}>
                {highlight}
              </mark>
              {text.slice(at + highlight.length)}
            </>
          )}
        </span>
      )
    }
    return (
      <span ref={setBox} className={cn('block', className)} data-proof="animated">
        <BlurHighlight
          key={text}
          ref={handle}
          highlightedBits={bits}
          highlightColor={UNDERLINE}
          highlightClassName={MARK}
          blurAmount={3}
          inactiveOpacity={0}
          blurDuration={0.35}
          highlightDelay={0.3}
          highlightDuration={0.6}
          highlightDirection="left"
          viewportOptions={VIEWPORT}
        >
          {text}
        </BlurHighlight>
      </span>
    )
  }),
)
