// src/lib/perf/PerfProbe.tsx — renders nothing. Mounted once beside <App /> in main.tsx; its effect runs after the
// first commit, which is the moment "reopen" is measured from.
import { useEffect } from 'react'
import { startPerfCollection } from '@/lib/perf/collect'

export function PerfProbe() {
  useEffect(() => {
    startPerfCollection()
  }, [])
  return null
}
