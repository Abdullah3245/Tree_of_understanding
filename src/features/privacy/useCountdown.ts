// src/features/privacy/useCountdown.ts — the lock-out wait ("Try again in 0:30"), ticking every second from a timestamp.
// Timestamps, not a decrementing counter: a sleeping laptop or a throttled background tab still shows the right time.
import { useEffect, useState } from 'react'

/** Milliseconds left until `until` (epoch ms); 0 when there is nothing to wait for. Re-renders once a second meanwhile. */
export function useCountdown(until: number, now: () => number = Date.now): number {
  const [, setTick] = useState(0)
  const remaining = Math.max(0, until - now())
  useEffect(() => {
    if (until - now() <= 0) return
    const timer = setInterval(() => {
      setTick((t) => t + 1)
      if (until - now() <= 0) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [until, now])
  return remaining
}
