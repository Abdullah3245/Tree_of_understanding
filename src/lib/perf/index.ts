// src/lib/perf/index.ts — timers and frame-rate measurement. Framework-free; import the badge from '@/lib/perf/overlay'
// and the start-up collector from '@/lib/perf/collect' (those two touch the DOM and the store).
export * from '@/lib/perf/metrics'
export * from '@/lib/perf/fps'
// PLAN §2: `@/lib/perf` exports PerfProbe (mounted beside <App /> in main.tsx, D6).
export { PerfProbe } from '@/lib/perf/PerfProbe'
