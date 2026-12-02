import { describe, expect, it } from 'vitest'
import { isLocalDate, localDateAt, weekdayOf } from '../src/domain/local-date'
import { resolveSchedule } from '../src/domain/schedule'
import type { DayAssignment, WeeklyScheduleVersion, WorkoutTemplate } from '../src/domain/types'

const rest: DayAssignment = { kind: 'rest' }
const assignment: DayAssignment = { kind: 'template', templateId: 'example-workout' }
const template: WorkoutTemplate = {
  id: 'example-workout',
  name: 'Example workout',
  archived: true,
  phases: {
    warmup: [],
    main: [{ id: 'example-set', exerciseId: 'example-exercise', sets: 1, target: { mode: 'reps', reps: 5 }, restSeconds: 0 }],
    cooldown: [],
  },
}
const first: WeeklyScheduleVersion = {
  effectiveFrom: '2026-11-30',
  days: { mon: assignment, tue: rest, wed: rest, thu: rest, fri: rest, sat: rest, sun: rest },
}
const second: WeeklyScheduleVersion = {
  effectiveFrom: '2026-12-07',
  days: { ...first.days, mon: rest },
}
const plan = { scheduleVersions: [first, second], templates: [template], overrides: [] }

describe('LocalDate', () => {
  it('validates Gregorian dates, including leap years', () => {
    expect(isLocalDate('2024-02-29')).toBe(true)
    expect(weekdayOf('2024-02-29')).toBe('thu')
    for (const invalid of ['2026-02-29', '2026-04-31', '2026-1-01', '2026-13-01']) {
      expect(isLocalDate(invalid)).toBe(false)
    }
  })

  it('changes from Sunday to Monday at midnight in Bangkok', () => {
    const sunday = localDateAt(new Date('2026-11-29T16:59:59Z'))
    const monday = localDateAt(new Date('2026-11-29T17:00:00Z'))

    expect(sunday).toBe('2026-11-29')
    expect(weekdayOf(sunday)).toBe('sun')
    expect(monday).toBe('2026-11-30')
    expect(weekdayOf(monday)).toBe('mon')
  })
})

describe('resolveSchedule', () => {
  it('selects the latest effective version and distinguishes rest from unplanned', () => {
    expect(resolveSchedule('2026-11-29', plan)).toEqual({ kind: 'unplanned' })
    expect(resolveSchedule('2026-11-30', plan)).toEqual({ kind: 'template', source: 'weekly', template })
    expect(resolveSchedule('2026-12-01', plan)).toEqual({ kind: 'rest', source: 'weekly' })
    expect(resolveSchedule('2026-12-07', plan)).toEqual({ kind: 'rest', source: 'weekly' })
  })

  it('gives rest and template overrides precedence over the weekly schedule', () => {
    const withOverrides = {
      ...plan,
      overrides: [
        { date: '2026-11-30', assignment: rest },
        { date: '2026-12-07', assignment },
      ],
    }

    expect(resolveSchedule('2026-11-30', withOverrides)).toEqual({ kind: 'rest', source: 'override' })
    expect(resolveSchedule('2026-12-07', withOverrides)).toEqual({ kind: 'template', source: 'override', template })
    expect(resolveSchedule('2026-11-30', plan)).toEqual({ kind: 'template', source: 'weekly', template })
  })

  it('reports a missing template reference', () => {
    expect(resolveSchedule('2026-11-30', { ...plan, templates: [] })).toEqual({
      kind: 'missing-template',
      source: 'weekly',
      templateId: 'example-workout',
    })
  })
})
