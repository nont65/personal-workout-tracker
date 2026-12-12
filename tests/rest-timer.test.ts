import { describe, expect, it } from 'vitest'
import { createExamplePlan } from '../src/domain/example-plan'
import { changeRestTimer, remainingRestMs, type RestTimer } from '../src/domain/rest-timer'
import { logSet, skipRest, startSession, updateSessionTimer } from '../src/domain/session'

const idle: RestTimer = { status: 'idle', durationMs: 20_000 }
const run = () => changeRestTimer(idle, { kind: 'start', now: 1000, runId: 'run-1' })

describe('rest timer', () => {
  it('uses real elapsed time, keeps the remaining time paused, and resets to a new run', () => {
    const running = run()
    expect(running).toEqual({ status: 'running', durationMs: 20_000, runId: 'run-1', deadlineMs: 21_000 })
    expect(remainingRestMs(running, 6_000)).toBe(15_000)
    const paused = changeRestTimer(running, { kind: 'pause', now: 6_000 })
    expect(remainingRestMs(paused, 40_000)).toBe(15_000)
    const resumed = changeRestTimer(paused, { kind: 'resume', now: 40_000 })
    expect(resumed).toEqual({ status: 'running', durationMs: 20_000, runId: 'run-1', deadlineMs: 55_000 })
    expect(changeRestTimer(resumed, { kind: 'expire', now: 55_000, runId: 'run-1', deadlineMs: 21_000 })).toBe(resumed)
    const reset = changeRestTimer(resumed, { kind: 'reset', now: 41_000 })
    expect(reset).toEqual(idle)
    expect(changeRestTimer(reset, { kind: 'start', now: 42_000, runId: 'run-2' })).toMatchObject({ runId: 'run-2' })
  })

  it('completes exactly at the deadline and ignores stale or repeated callbacks', () => {
    const running = run()
    const expiry = { kind: 'expire', now: 21_000, runId: 'run-1', deadlineMs: 21_000 } as const
    expect(changeRestTimer(running, { ...expiry, now: 20_999 })).toBe(running)
    expect(changeRestTimer(running, { ...expiry, runId: 'older-run' })).toBe(running)
    const done = changeRestTimer(running, expiry)
    expect(done).toEqual({ status: 'completed', durationMs: 20_000, runId: 'run-1' })
    expect(changeRestTimer(done, expiry)).toBe(done)
    expect(remainingRestMs(done, 42_000)).toBe(0)
    expect(remainingRestMs(running, 42_000)).toBe(0)
    expect(changeRestTimer(done, { kind: 'reset', now: 42_000 })).toEqual(idle)
  })

  it.each(['pause', 'reset'] as const)('settles expiration before a late %s', (kind) => {
    expect(changeRestTimer(run(), { kind, now: 21_000 })).toMatchObject({ status: 'completed' })
  })

  it('recovers a persisted timer after time passes and keeps the next set when skipped', () => {
    const plan = createExamplePlan()
    const item = plan.templates[0]!.phases.main[0]!
    item.sets = 2
    item.restSeconds = 20
    const started = startSession(plan, new Date('2026-12-02T02:00:00Z'), 'session')
    const first = { phase: 'main', itemId: 'example-set', setNumber: 1 } as const
    const next = { ...first, setNumber: 2 }
    const running = logSet(started, first, { actualReps: 3 }, 1000)
    if (running.step !== 'rest' || running.timer.status !== 'running') throw new Error('Expected rest to start on set save')
    const { runId, deadlineMs } = running.timer
    const persisted = structuredClone(running)
    const recovered = updateSessionTimer(persisted, next, { kind: 'expire', now: 60_000, runId, deadlineMs })
    expect(recovered).toMatchObject({ step: 'rest', next, timer: { status: 'completed' } })
    expect(skipRest(recovered, next)).toMatchObject({ step: 'working', current: next })
    expect(skipRest(running, next)).toMatchObject({ step: 'working', current: next })
    expect(() => updateSessionTimer(running, first, { kind: 'reset', now: 60_000 })).toThrow()
  })
})
