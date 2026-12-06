import { expect, it } from 'vitest'
import { formatDuration } from '../src/domain/duration-format'
import { formatSetResult, formatTarget } from '../src/domain/session'

it.each([
  [0, '0 วินาที'],
  [59, '59 วินาที'],
  [60, '01:00 นาที'],
  [90, '01:30 นาที'],
  [3599, '59:59 นาที'],
  [3600, '01:00:00 ชั่วโมง'],
  [3661, '01:01:01 ชั่วโมง'],
  [360000, '100:00:00 ชั่วโมง'],
])('formats %i seconds as %s', (seconds, expected) => {
  expect(formatDuration(seconds)).toBe(expected)
})

it('uses the same duration format for targets and stored results', () => {
  expect(formatTarget({ mode: 'duration', durationSeconds: 60 })).toBe('01:00 นาที')
  expect(formatSetResult({
    phase: 'main', itemId: 'timed', setNumber: 1, status: 'done', actualDurationSeconds: 3661,
  })).toBe('01:01:01 ชั่วโมง')
})
