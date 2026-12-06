import * as React from 'react'
import { plural } from '@/lib/copy'
import { NODE_H, NODE_R } from '@/lib/graph/geometry'
import { cn } from '@/lib/utils'

// D8 / plan 60 §4: the ONE visual for a concept node. The map renders it inside its positioned <g>; Hello styles
// renders it in a small <svg>. It draws an SVG <g> centred on (0, 0) and never sets a transform on the caller's <g>.
// No SVG filters (150 nodes must pan above 50 fps): the shadow is a second rect. Colours come from the design tokens
// through Tailwind fill-/stroke- utilities, so `transition-colors` animates state changes (160 ms, plan 60 §3).
// Motion here is CSS only (no React work per frame): the selected halo settles in (`animate-halo-in`), the link-mode
// "+" badge pops in after `--badge-delay`, a changed file count rolls up (`animate-count-in`), and colour changes wait
// `--hop-delay` while the map ripples a depth change outwards. All of it is switched off under reduced motion by the
// base stylesheet (and by map.css on the map).

export type ConceptNodeState =
  | 'default'
  | 'hover'
  | 'focus'
  | 'selected'
  | 'dimmed'
  | 'target'
  | 'linked'
  | 'drop'
  | 'dragging'
  | 'disabled'

export const CONCEPT_NODE_STATES: readonly ConceptNodeState[] = [
  'default',
  'hover',
  'focus',
  'selected',
  'dimmed',
  'target',
  'linked',
  'drop',
  'dragging',
  'disabled',
]

/** Canvas font strings for measuring (after document.fonts.ready). Title 15 px bold, meta 12 px regular. */
export const NODE_TITLE_FONT = '700 15px Cantarell'
export const NODE_META_FONT = '400 12px Cantarell'
export const NODE_TITLE_SIZE = 15
export const NODE_META_SIZE = 12
/** Layout inside the node, relative to its left edge / centre line. */
export const NODE_DOT_X = 20
export const NODE_DOT_R = 4
export const NODE_TITLE_X = 34
export const NODE_TITLE_BASELINE = -2
export const NODE_META_BASELINE = 15

export interface ConceptNodeShapeProps {
  /** Already fitted to the width by the caller (truncateToWidth with NODE_TITLE_FONT). */
  title: string
  fileCount: number
  /** Node width from nodeWidth(measuredTitleWidth). */
  width: number
  state: ConceptNodeState
  className?: string
}

interface Look {
  body: string
  strokeWidth: number
  dash?: string
  title: string
  titleWeight: 400 | 700
  meta: string | null // null = hidden
  dot: string
  shadow: 'rest' | 'lifted' | null
}

const LOOK: Record<ConceptNodeState, Look> = {
  default: {
    body: 'fill-surface stroke-mist-300',
    strokeWidth: 1,
    title: 'fill-navy',
    titleWeight: 700,
    meta: 'fill-mist-700',
    dot: 'fill-blue-500',
    shadow: 'rest',
  },
  hover: {
    body: 'fill-surface stroke-blue-500',
    strokeWidth: 1.5,
    title: 'fill-navy',
    titleWeight: 700,
    meta: 'fill-mist-700',
    dot: 'fill-blue-500',
    shadow: 'rest',
  },
  focus: {
    body: 'fill-surface stroke-mist-300',
    strokeWidth: 1,
    title: 'fill-navy',
    titleWeight: 700,
    meta: 'fill-mist-700',
    dot: 'fill-blue-500',
    shadow: 'rest',
  },
  selected: {
    body: 'fill-navy stroke-navy',
    strokeWidth: 1,
    title: 'fill-mint',
    titleWeight: 700,
    meta: 'fill-mist-300',
    dot: 'fill-blue-300',
    shadow: 'rest',
  },
  // Faded nodes lose fill, weight, count and shadow, never contrast: mist-700 on mint is 5.73:1.
  dimmed: {
    body: 'fill-mint stroke-mist-200',
    strokeWidth: 1,
    title: 'fill-mist-700',
    titleWeight: 400,
    meta: null,
    dot: 'fill-mist-300',
    shadow: null,
  },
  target: {
    body: 'fill-surface stroke-blue-500',
    strokeWidth: 1.5,
    dash: '4 3',
    title: 'fill-navy',
    titleWeight: 700,
    meta: 'fill-mist-700',
    dot: 'fill-blue-500',
    shadow: 'rest',
  },
  linked: {
    body: 'fill-mist-100 stroke-mist-300',
    strokeWidth: 1,
    dash: '4 3',
    title: 'fill-mist-700',
    titleWeight: 700,
    meta: 'fill-mist-700',
    dot: 'fill-mist-300',
    shadow: null,
  },
  drop: {
    body: 'fill-blue-50 stroke-blue-600',
    strokeWidth: 2,
    title: 'fill-navy',
    titleWeight: 700,
    meta: 'fill-mist-700',
    dot: 'fill-blue-500',
    shadow: 'rest',
  },
  dragging: {
    body: 'fill-surface stroke-blue-500',
    strokeWidth: 1.5,
    title: 'fill-navy',
    titleWeight: 700,
    meta: 'fill-mist-700',
    dot: 'fill-blue-500',
    shadow: 'lifted',
  },
  disabled: {
    body: 'fill-surface stroke-mist-300',
    strokeWidth: 1,
    title: 'fill-navy',
    titleWeight: 700,
    meta: 'fill-mist-700',
    dot: 'fill-blue-500',
    shadow: 'rest',
  },
}

/** Stroke drawn around a rounded rect `grow` px outside the node body (focus outline, halo, drop ring). */
function Ring({
  w,
  grow,
  className,
  strokeWidth,
}: {
  w: number
  grow: number
  className: string
  strokeWidth: number
}) {
  return (
    <rect
      x={-w / 2 - grow}
      y={-NODE_H / 2 - grow}
      width={w + grow * 2}
      height={NODE_H + grow * 2}
      rx={NODE_R + grow}
      className={cn('fill-none', className)}
      strokeWidth={strokeWidth}
      aria-hidden="true"
    />
  )
}

export const ConceptNodeShape = React.memo(
  React.forwardRef<SVGGElement, ConceptNodeShapeProps>(function ConceptNodeShape(
    { title, fileCount, width, state, className },
    ref,
  ) {
    const look = LOOK[state]
    // The count rolls only when it changes after the first paint (React's "store information from previous renders").
    const [count, setCount] = React.useState({ value: fileCount, rolled: false })
    if (count.value !== fileCount) setCount({ value: fileCount, rolled: true })
    const w = width
    const left = -w / 2
    const meta = state === 'linked' ? 'Linked' : plural(fileCount, 'file')
    // Without a meta line (dimmed) the title sits on the centre line; the dot follows the title's x-height.
    const titleY = look.meta ? NODE_TITLE_BASELINE : 5

    return (
      <g
        ref={ref}
        className={cn(
          'map-node-body transition-opacity duration-160',
          state === 'disabled' && 'cursor-not-allowed opacity-50',
          state === 'hover' && 'cursor-grab',
          state === 'dragging' && 'cursor-grabbing',
          className,
        )}
        data-state={state}
        style={{
          // Cluster collapse (D8) and the drop lift drive these variables; the caller's positioned <g> is never touched.
          transform: 'translate(var(--node-dx, 0px), var(--node-dy, 0px)) scale(var(--node-scale, 1))',
          transformOrigin: '0 0',
          transition: 'transform 120ms var(--ease-out)',
          ...(state === 'drop' ? ({ '--node-scale': 1.04 } as React.CSSProperties) : null),
        }}
      >
        {state === 'selected' && (
          <Ring w={w} grow={6} className="origin-[0_0] animate-halo-in stroke-blue-200" strokeWidth={3} />
        )}
        {state === 'drop' && <Ring w={w} grow={4} className="stroke-blue-200" strokeWidth={3} />}
        {look.shadow && (
          <rect
            x={left}
            y={-NODE_H / 2 + (look.shadow === 'lifted' ? 4 : 1)}
            width={w}
            height={NODE_H}
            rx={NODE_R}
            className={look.shadow === 'lifted' ? 'fill-shade/12' : 'fill-shade/6'}
            aria-hidden="true"
          />
        )}
        <rect
          className={cn('node-body transition-colors delay-(--hop-delay) duration-160', look.body)}
          x={left}
          y={-NODE_H / 2}
          width={w}
          height={NODE_H}
          rx={NODE_R}
          strokeWidth={look.strokeWidth}
          strokeDasharray={look.dash}
        />
        {state === 'focus' && <Ring w={w} grow={3} className="stroke-blue-600" strokeWidth={2} />}
        <circle
          className={cn('transition-colors delay-(--hop-delay) duration-160', look.dot)}
          cx={left + NODE_DOT_X}
          cy={titleY - 5}
          r={NODE_DOT_R}
        />
        <text
          className={cn(
            'node-title font-sans transition-colors delay-(--hop-delay) duration-160 select-none',
            look.title,
          )}
          x={left + NODE_TITLE_X}
          y={titleY}
          fontSize={NODE_TITLE_SIZE}
          fontWeight={look.titleWeight}
        >
          {title}
        </text>
        {look.meta && (
          <text
            key={fileCount}
            className={cn(
              'node-meta font-sans transition-colors delay-(--hop-delay) duration-160 select-none',
              count.rolled && 'animate-count-in',
              look.meta,
            )}
            onAnimationEnd={count.rolled ? () => setCount({ value: fileCount, rolled: false }) : undefined}
            x={left + NODE_TITLE_X}
            y={NODE_META_BASELINE}
            fontSize={NODE_META_SIZE}
          >
            {meta}
          </text>
        )}
        {state === 'target' && (
          <g transform={`translate(${w / 2 - 6} ${-NODE_H / 2 + 6})`} aria-hidden="true">
            <g
              className="origin-[0_0] animate-badge-in"
              // Read here, on the badge: a delay inside the --animate-badge-in token would resolve at :root.
              style={{ animationDelay: 'var(--badge-delay, 0ms)' }}
              data-node-badge=""
            >
              <circle r={10} className="fill-action" />
              <path
                d="M-4.5 0H4.5M0 -4.5V4.5"
                className="stroke-white"
                strokeWidth={2}
                strokeLinecap="round"
              />
            </g>
          </g>
        )}
      </g>
    )
  }),
)
