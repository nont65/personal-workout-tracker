import { describe, expect, it } from 'vitest'
import { createExamplePlan } from '../src/domain/example-plan'
import { emptyPlan } from '../src/domain/library'
import { datesInWeek, shiftLocalDate } from '../src/domain/local-date'
import { applyScheduleChange, resolveSchedule } from '../src/domain/schedule'
import type { DayAssignment } from '../src/domain/types'

const rest: DayAssignment = { kind: 'rest' }

describe('schedule changes', () => {
  it('adds, replaces and clears an override without changing the week', () => {
    const plan = createExamplePlan()
    const date = '2026-12-02'
    const daily = applyScheduleChange(plan, { kind: 'daily', date, assignment: rest })
    expect(resolveSchedule(date, daily)).toEqual({ kind: 'rest', source: 'override' })
    expect(resolveSchedule('2026-12-03', daily)).toMatchObject({ kind: 'template', source: 'weekly' })
    const replaced = applyScheduleChange(daily, { kind: 'daily', date, assignment: { kind: 'template', templateId: plan.templates[0]!.id } })
    expect(replaced.overrides).toHaveLength(1)
    expect(resolveSchedule(date, replaced)).toMatchObject({ kind: 'template', source: 'override' })
    const cleared = applyScheduleChange(replaced, { kind: 'clear', date })
    expect(cleared.overrides).toEqual([])
    expect(cleared.scheduleVersions).toBe(plan.scheduleVersions)
    expect(resolveSchedule(date, cleared)).toEqual(resolveSchedule(date, plan))
  })

  it('clears the only planned date back to unplanned when the weekly schedule is empty', () => {
    const date = '2026-12-02'
    const daily = applyScheduleChange(emptyPlan(), { kind: 'daily', date, assignment: rest })
    const cleared = applyScheduleChange(daily, { kind: 'clear', date })
    expect(resolveSchedule(date, cleared)).toEqual({ kind: 'unplanned' })
  })

  it('uses rest for the other weekdays of the first version', () => {
    const plan = createExamplePlan()
    plan.scheduleVersions = []
    const { id: templateId } = plan.templates[0]!
    const saved = applyScheduleChange(plan, { kind: 'permanent', date: '2026-12-02', effectiveFrom: '2026-12-01', assignment: { kind: 'template', templateId } })
    expect(saved.scheduleVersions).toHaveLength(1)
    expect(resolveSchedule('2026-11-30', saved)).toEqual({ kind: 'unplanned' })
    expect(resolveSchedule('2026-12-01', saved)).toEqual({ kind: 'rest', source: 'weekly' })
    expect(resolveSchedule('2026-12-02', saved)).toMatchObject({ kind: 'template', source: 'weekly' })
    expect(resolveSchedule('2026-12-03', saved)).toEqual({ kind: 'rest', source: 'weekly' })
  })

  it.each(['2026-12-07', '2026-12-08'])('propagates the chosen weekday starting at %s', (effectiveFrom) => {
    const plan = createExamplePlan()
    const initial = plan.scheduleVersions[0]!
    const first = { ...initial, effectiveFrom: '2026-12-01' }
    const second = { ...initial, effectiveFrom: '2026-12-08', days: { ...initial.days, fri: rest } }
    const third = { ...initial, effectiveFrom: '2026-12-15', days: { ...initial.days, mon: rest } }
    plan.scheduleVersions = [third, first, second]
    plan.overrides = [{ date: '2026-12-16', assignment: initial.days.wed }]

    const saved = applyScheduleChange(plan, { kind: 'permanent', date: '2026-12-02', effectiveFrom, assignment: rest })
    const dates = [...new Set([first.effectiveFrom, second.effectiveFrom, third.effectiveFrom, effectiveFrom])].sort()
    expect(saved.scheduleVersions.map((version) => version.effectiveFrom)).toEqual(dates)
    expect(saved.scheduleVersions[0]).toBe(first)
    expect(saved.scheduleVersions.find((version) => version.effectiveFrom === '2026-12-08')?.days)
      .toEqual({ ...second.days, wed: rest })
    expect(saved.scheduleVersions.at(-1)?.days).toEqual({ ...third.days, wed: rest })
    expect(resolveSchedule('2026-12-02', saved)).toMatchObject({ kind: 'template', source: 'weekly' })
    expect(resolveSchedule('2026-12-16', saved)).toMatchObject({ kind: 'template', source: 'override' })
    expect(saved.overrides).toBe(plan.overrides)
    expect(second.days.wed).toEqual(initial.days.wed)
  })

  it('rejects missing, archived and empty templates for new assignments', () => {
    const plan = createExamplePlan()
    const template = plan.templates[0]!
    const choose = (templateId: string) => applyScheduleChange(plan, {
      kind: 'daily', date: '2026-12-02', assignment: { kind: 'template', templateId },
    })
    expect(() => choose('missing')).toThrow()
    template.archived = true
    expect(() => choose(template.id)).toThrow()
    expect(resolveSchedule('2026-12-02', plan)).toMatchObject({ kind: 'template', template: { archived: true } })
    template.archived = false
    template.phases.main = []
    expect(() => choose(template.id)).toThrow()
  })

  it('rejects impossible calendar dates on edits', () => {
    expect(() => applyScheduleChange(emptyPlan(), { kind: 'daily', date: '2026-02-29', assignment: rest })).toThrow()
    expect(() => applyScheduleChange(emptyPlan(), {
      kind: 'permanent', date: '2026-12-02', effectiveFrom: '2026-04-31', assignment: rest,
    })).toThrow()
  })
})

describe('week navigation', () => {
  it('shows the Monday through Sunday that contains a date across calendar boundaries', () => {
    expect(datesInWeek('2027-01-03')).toEqual([
      '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03',
    ])
    expect(shiftLocalDate('2024-03-01', -1)).toBe('2024-02-29')
    expect(shiftLocalDate('0001-01-01', -1)).toBeUndefined()
    expect(datesInWeek('9999-12-31').at(-1)).toBe('9999-12-31')
  })
})
