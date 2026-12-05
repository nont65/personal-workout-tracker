import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { useSetStopwatch } from '../src/composables/set-stopwatch'

describe('set stopwatch', () => {
  let scope: ReturnType<typeof effectScope>

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    scope = effectScope()
  })

  afterEach(() => {
    scope.stop()
    vi.useRealTimers()
  })

  it('excludes time spent paused and keeps the total after stopping', () => {
    const timer = scope.run(useSetStopwatch)!
    expect(timer.status.value).toBe('idle')

    timer.start()
    vi.advanceTimersByTime(2500)
    timer.pause()
    vi.advanceTimersByTime(10_000)
    expect(timer.status.value).toBe('paused')
    expect(timer.seconds.value).toBe(2)

    timer.start()
    vi.advanceTimersByTime(500)
    expect(timer.stop()).toBe(3)
    vi.advanceTimersByTime(10_000)
    expect(timer.status.value).toBe('stopped')
    expect(timer.seconds.value).toBe(3)

    timer.start()
    expect(timer.seconds.value).toBe(0)
    vi.advanceTimersByTime(1000)
    expect(timer.seconds.value).toBe(1)
  })

  it('samples elapsed time even when display ticks are delayed and clears the interval on reset or exit', () => {
    const timer = scope.run(useSetStopwatch)!
    timer.start()
    vi.setSystemTime(45_000)
    expect(timer.stop()).toBe(45)

    timer.start()
    timer.reset()
    expect(timer.status.value).toBe('idle')
    expect(timer.seconds.value).toBe(0)
    expect(vi.getTimerCount()).toBe(0)

    timer.start()
    scope.stop()
    expect(vi.getTimerCount()).toBe(0)
  })
})
