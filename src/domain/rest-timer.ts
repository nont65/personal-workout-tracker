import type { Id } from './types'

export type RestTimer =
  | { status: 'idle'; durationMs: number }
  | { status: 'running'; durationMs: number; runId: Id; deadlineMs: number }
  | { status: 'paused'; durationMs: number; runId: Id; remainingMs: number }
  | { status: 'completed'; durationMs: number; runId: Id }

export type TimerAction =
  | { kind: 'start'; now: number; runId: Id }
  | { kind: 'pause' | 'resume' | 'reset'; now: number }
  | { kind: 'expire'; now: number; runId: Id; deadlineMs: number }

export function remainingRestMs(timer: RestTimer, now: number): number {
  if (timer.status === 'running') return Math.max(0, timer.deadlineMs - now)
  if (timer.status === 'paused') return timer.remainingMs
  return timer.status === 'idle' ? timer.durationMs : 0
}

export function changeRestTimer(timer: RestTimer, action: TimerAction): RestTimer {
  const { durationMs } = timer
  if (action.kind === 'start' && timer.status === 'idle') {
    return { status: 'running', durationMs, runId: action.runId, deadlineMs: action.now + durationMs }
  }

  if (action.kind === 'resume' && timer.status === 'paused') {
    return { status: 'running', durationMs, runId: timer.runId, deadlineMs: action.now + timer.remainingMs }
  }

  if (action.kind === 'expire' &&
      (timer.status !== 'running' || timer.runId !== action.runId || timer.deadlineMs !== action.deadlineMs)) {
    return timer
  }

  if (timer.status === 'running' && (action.kind === 'expire' || action.kind === 'pause' || action.kind === 'reset')) {
    const remainingMs = remainingRestMs(timer, action.now)
    if (remainingMs === 0) return { status: 'completed', durationMs, runId: timer.runId }
    if (action.kind === 'pause') return { status: 'paused', durationMs, runId: timer.runId, remainingMs }
  }

  if (action.kind === 'reset' && timer.status !== 'idle') return { status: 'idle', durationMs }
  return timer
}
