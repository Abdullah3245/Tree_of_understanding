// src/features/linking/LinkThread.tsx — the signature "link made" moment (plan 60 §3, D8). When a link is confirmed,
// a dashed blue thread draws from where the link came from (the file row a drag started on, or the panel's link
// button) to the border of the target node (360 ms), then fades (200 ms). The map plays the rest inside the node, where
// it follows the camera: the ring that grows out of it (useLinkPulse, 520 ms, starting as the thread arrives) and the
// rolled file count (ConceptNodeShape). One ring only: this layer used to draw a second, fixed one on top.
// Purely visual: pointer-events none, aria-hidden, nothing under reduced motion. Safe to mount more than once — only
// the first mounted instance draws.
import { useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, useReducedMotion } from 'motion/react'
import { getNodeClientRect } from '@/features/map'
import { EASE } from '@/lib/motion'
import { useAppStore } from '@/lib/store'
import { borderPoint, THREAD_DRAW_MS, THREAD_FADE_MS, threadPath } from './helpers'
import { useLinkFx, type ClientPoint } from './linkFx'

interface Play {
  id: number
  from: ClientPoint
  to: ClientPoint
}

let owner: symbol | null = null

export function LinkThread() {
  const reduced = useReducedMotion()
  const [me] = useState(() => Symbol('LinkThread'))
  const [play, setPlay] = useState<Play | null>(null)
  const maskId = useId()

  useEffect(() => {
    owner ??= me
    const unsubscribe = useAppStore.subscribe(
      (s) => s.lastLinked,
      (linked) => {
        owner ??= me // the previous owner unmounted: the next instance that hears a link takes over
        if (owner !== me) return // another LinkThread is mounted and draws
        const fx = useLinkFx.getState()
        const flight = fx.flight
        if (!linked || !flight || flight.conceptId !== linked.conceptId) return
        fx.land()
        if (reduced) return
        // Wait one frame so the node's new count / state has rendered and the popover has started to leave.
        requestAnimationFrame(() => {
          const r = getNodeClientRect(linked.conceptId)
          if (!r || r.width === 0) return
          setPlay({ id: flight.id, from: flight.from, to: borderPoint(flight.from, r) })
        })
      },
    )
    return () => {
      unsubscribe()
      if (owner === me) owner = null
    }
  }, [me, reduced])

  useEffect(() => {
    if (!play) return
    const t = setTimeout(() => setPlay(null), THREAD_DRAW_MS + THREAD_FADE_MS + 80)
    return () => clearTimeout(t)
  }, [play])

  if (!play || reduced || typeof document === 'undefined') return null
  const d = threadPath(play.from, play.to)
  return createPortal(
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-(--z-popover)" data-link-thread="">
      <svg className="absolute inset-0 size-full overflow-visible" key={play.id}>
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <motion.path
              d={d}
              fill="none"
              stroke="white"
              strokeWidth={8}
              strokeLinecap="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: THREAD_DRAW_MS / 1000, ease: EASE.out }}
            />
          </mask>
        </defs>
        <motion.g
          initial={{ opacity: 1 }}
          animate={{ opacity: 0 }}
          transition={{ delay: THREAD_DRAW_MS / 1000, duration: THREAD_FADE_MS / 1000, ease: EASE.in }}
        >
          <path
            d={d}
            mask={`url(#${maskId})`}
            fill="none"
            className="stroke-blue-500"
            strokeWidth={2}
            strokeDasharray="6 5"
            strokeLinecap="round"
          />
          <circle cx={play.from.x} cy={play.from.y} r={3.5} className="fill-blue-500" />
        </motion.g>
      </svg>
    </div>,
    document.body,
  )
}
