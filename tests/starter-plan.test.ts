import { describe, expect, it } from 'vitest'
import { changeLibrary } from '../src/domain/library'
import { resolveSchedule, type ScheduleResolution } from '../src/domain/schedule'
import { createStarterPlan } from '../src/domain/starter-plan'
import { phases } from '../src/domain/types'

const firstDay = '2026-12-02'

describe('starter plan', () => {
  it('starts on the supplied date and resolves the approved Monday-to-Sunday schedule', () => {
    const plan = createStarterPlan(firstDay)
    expect(plan.scheduleVersions.map((version) => version.effectiveFrom)).toEqual([firstDay])
    expect(resolveSchedule('2026-12-01', plan)).toEqual({ kind: 'unplanned' })
    expect(resolveSchedule(firstDay, plan)).toMatchObject({ kind: 'template', template: { name: 'Strength B' } })

    const name = (resolution: ScheduleResolution) =>
      resolution.kind === 'template' ? resolution.template.name : resolution.kind
    const dates = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']
    expect(dates.map((date) => name(resolveSchedule(date, plan)))).toEqual([
      'Strength A', 'Elliptical', 'Strength B', 'Active Recovery', 'Strength C', 'rest', 'rest',
    ])
  })

  it('contains editable templates with unique prescriptions and references supported by the catalog', () => {
    const plan = createStarterPlan(firstDay)
    expect(plan.exercises).toHaveLength(8)
    expect(new Set(plan.exercises.map(({ id }) => id)).size).toBe(8)
    expect(new Set(plan.templates.map(({ id }) => id)).size).toBe(5)
    expect(plan.templates.every(({ archived }) => !archived)).toBe(true)
    const prescriptions = plan.templates.flatMap((template) => phases.flatMap((phase) => template.phases[phase]))
    expect(new Set(prescriptions.map(({ id }) => id)).size).toBe(15)
    expect(prescriptions.every((item) => item.sets === 1 && item.restSeconds === 0)).toBe(true)
    expect(prescriptions.filter(({ preferredZones }) => preferredZones)).toMatchObject([{
      exerciseId: 'elliptical-machine',
      target: { mode: 'duration', durationSeconds: 120 },
      preferredZones: { min: 1, max: 2 },
    }])

    const unusedId = () => { throw new Error('Stored records should keep their IDs') }
    for (const exercise of plan.exercises) {
      expect(() => changeLibrary(plan, { kind: 'save-exercise', mode: 'edit', exercise }, unusedId)).not.toThrow()
    }
    for (const template of plan.templates) {
      expect(() => changeLibrary(plan, { kind: 'save-template', mode: 'edit', template }, unusedId)).not.toThrow()
    }
  })
})
