// D3: the map kit's and the testing kit's fps tests, merged (both meters live in one superset fps.ts).
import {
  EMPTY_FRAME_STATS,
  createFpsMeter,
  createFrameMeter,
  measureFps,
  summarizeFrames,
  type FpsClock,
} from '@/lib/perf/fps'

describe('summarizeFrames', () => {
  it('reports fps, the 95th percentile, the worst frame and frames slower than 20 ms', () => {
    const deltas = [...Array<number>(57).fill(16.7), 25, 33.4, 50]
    const s = summarizeFrames(deltas)
    expect(s.frames).toBe(60)
    expect(s.ms).toBeCloseTo(1060.3, 1)
    expect(s.fps).toBe(56.6)
    expect(s.p95FrameMs).toBe(25)
    expect(s.worstFrameMs).toBe(50)
    expect(s.slowFrames).toBe(3)
    expect(summarizeFrames([])).toBe(EMPTY_FRAME_STATS)
  })
})

describe('createFrameMeter', () => {
  it('counts the frames between start and stop', () => {
    const queue: FrameRequestCallback[] = []
    const cancelled: number[] = []
    const meter = createFrameMeter(
      (cb) => queue.push(cb),
      (handle) => cancelled.push(handle),
    )
    expect(meter.stop()).toBe(EMPTY_FRAME_STATS)
    meter.start()
    meter.start() // idempotent
    expect(queue).toHaveLength(1)
    for (const t of [1000, 1016, 1032, 1064]) queue.shift()!(t)
    expect(meter.running).toBe(true)
    const stats = meter.stop()
    expect(stats).toMatchObject({ frames: 3, ms: 64, worstFrameMs: 32, slowFrames: 1 })
    expect(stats.fps).toBeCloseTo(46.9, 1)
    expect(cancelled).toHaveLength(1)
    expect(meter.running).toBe(false)
  })
})

describe('createFpsMeter and measureFps', () => {
  it('summarises frame durations', () => {
    expect(summarizeFrames([])).toMatchObject({ frames: 0, fps: 0 })
    const steady = summarizeFrames(Array.from({ length: 120 }, () => 1000 / 60))
    expect(steady).toMatchObject({ frames: 120, seconds: 2, fps: 60, slowFrames: 0 })
    const janky = summarizeFrames([...Array.from({ length: 57 }, () => 16.7), 50, 33.4, 21])
    expect(janky.slowFrames).toBe(3)
    expect(janky.worstFrameMs).toBe(50)
    expect(janky.fps).toBeLessThan(60)
  })

  it('measures with an injected clock, reads a window, and stops', () => {
    let queued: ((t: number) => void) | null = null
    const clock: FpsClock = { request: (cb) => ((queued = cb), 1), cancel: () => (queued = null) }
    const meter = createFpsMeter(clock)
    meter.start()
    expect(meter.running).toBe(true)
    let t = 0
    const frame = (ms: number) => {
      t += ms
      queued?.(t)
    }
    frame(0) // first callback only sets the reference time
    for (let i = 0; i < 60; i++) frame(10) // 600 ms at 100 fps
    for (let i = 0; i < 10; i++) frame(40) // 400 ms at 25 fps
    expect(meter.read()).toMatchObject({ frames: 70, seconds: 1, fps: 70, slowFrames: 10 })
    expect(meter.read(400).fps).toBe(25)
    expect(meter.stop().frames).toBe(70)
    expect(meter.running).toBe(false)
    expect(queued).toBeNull()
  })

  it('keeps only the last 12 s of frames while it runs (the badge never grows without bound)', () => {
    let queued: ((t: number) => void) | null = null
    const clock: FpsClock = { request: (cb) => ((queued = cb), 1), cancel: () => (queued = null) }
    const meter = createFpsMeter(clock)
    meter.start()
    let t = 0
    queued!(t)
    for (let i = 0; i < 1500; i++) queued!((t += 10)) // 15 s at 100 fps
    const kept = meter.read()
    expect(kept.frames).toBe(1201) // frames whose end is within 12 000 ms of the newest one
    expect(kept.seconds).toBe(12)
    expect(meter.read(1000).fps).toBe(100)
  })

  it('measureFps resolves with a report', async () => {
    const report = await measureFps(80)
    expect(report.frames).toBeGreaterThan(0)
  })
})
