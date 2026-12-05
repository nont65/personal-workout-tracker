import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { useSetTimer } from '../src/composables/set-timer'

describe('set timer', () => {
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

  it('excludes time spent paused and reports elapsed time when stopped early', () => {
    const result = vi.fn()
    const timer = scope.run(() => useSetTimer(ref(10), result))!
    expect(timer.status.value).toBe('idle')
    expect(timer.seconds.value).toBe(10)

    timer.start()
    vi.advanceTimersByTime(2500)
    timer.pause()
    vi.advanceTimersByTime(10_000)
    expect(timer.status.value).toBe('paused')
    expect(timer.seconds.value).toBe(8)

    timer.start()
    vi.advanceTimersByTime(500)
    timer.stop()
    expect(result).toHaveBeenCalledExactlyOnceWith(3)
    vi.advanceTimersByTime(10_000)
    expect(timer.status.value).toBe('stopped')
    expect(timer.seconds.value).toBe(7)

    timer.start()
    expect(timer.seconds.value).toBe(10)
    vi.advanceTimersByTime(1000)
    expect(timer.seconds.value).toBe(9)
  })

  it('reports the target once at zero even when ticks are delayed and clears the interval on reset or exit', () => {
    const target = ref(10)
    const result = vi.fn()
    const timer = scope.run(() => useSetTimer(target, result))!
    timer.start()
    vi.setSystemTime(45_000)
    vi.advanceTimersByTime(200)
    expect(timer.status.value).toBe('completed')
    expect(timer.seconds.value).toBe(0)
    vi.advanceTimersByTime(1000)
    timer.stop()
    expect(result).toHaveBeenCalledExactlyOnceWith(10)

    timer.start()
    target.value = 20
    timer.reset()
    expect(timer.status.value).toBe('idle')
    expect(timer.seconds.value).toBe(20)
    expect(vi.getTimerCount()).toBe(0)

    timer.start()
    scope.stop()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not start without a countdown target', () => {
    const result = vi.fn()
    const timer = scope.run(() => useSetTimer(ref(0), result))!
    timer.start()
    expect(timer.status.value).toBe('idle')
    expect(timer.seconds.value).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
    expect(result).not.toHaveBeenCalled()
  })
})
