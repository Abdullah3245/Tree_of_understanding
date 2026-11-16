// src/app/ReducedMotionPolicy.tsx — the second half of the reduced-motion rule (plan 60 §3). App.tsx's
// <MotionConfig reducedMotion="user"> only stops transform and layout animations; Motion still plays opacity at its full
// duration (a 450 ms word reveal, a 240 ms lock-screen fade). Under prefers-reduced-motion every Motion animation in
// the tree is skipped instead: values jump to their end state, and exits finish at once. CSS animations get the same
// treatment from the base stylesheet (index.css), the map's from map.css, and tween() / WAAPI pulses check
// prefersReducedMotion() themselves.
import type { ReactNode } from 'react'
import { MotionConfig, useReducedMotion } from 'motion/react'

export function ReducedMotionPolicy({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion() === true
  return <MotionConfig skipAnimations={reduced}>{children}</MotionConfig>
}
