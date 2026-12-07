import { describe, expect, it } from 'vitest'
import { createBackup, parseBackup } from '../src/domain/backup'
import { createExamplePlan } from '../src/domain/example-plan'
import { shiftLocalDate } from '../src/domain/local-date'
import { resolveSchedule } from '../src/domain/schedule'
import { previewScheduleShift } from '../src/domain/schedule-shift'
import type { DayAssignment, WeeklyScheduleVersion } from '../src/domain/types'

const rest: DayAssignment = { kind: 'rest' }
const source = '2026-12-06'
const today = '2026-12-07'

function fixture() {
  const plan = createExamplePlan()
  const workout: DayAssignment = { kind: 'template', templateId: plan.templates[0]!.id }
  const week: WeeklyScheduleVersion = {
    effectiveFrom: '2026-12-01',
    days: { mon: workout, tue: rest, wed: workout, thu: rest, fri: rest, sat: rest, sun: workout },
  }
  plan.scheduleVersions = [week]
  return { plan, workout, week }
}

describe('shifting the workout schedule', () => {
  it('moves Sunday into Monday and shifts future versions and overrides without touching earlier days', () => {
    const { plan, workout, week } = fixture()
    plan.overrides = [{ date: '2026-12-09', assignment: rest }]
    plan.scheduleVersions.push({
      effectiveFrom: '2026-12-15', days: { ...week.days, tue: workout },
    })
    const before = structuredClone(plan)
    const { schedule, movedOverrides, conflicts } = previewScheduleShift(plan, { source, today, mode: 'ongoing' }, [])
    const updated = { ...plan, ...schedule }
    expect(plan).toEqual(before)
    expect(conflicts).toEqual([])
    expect(schedule.scheduleVersions.map(({ effectiveFrom }) => effectiveFrom)).toEqual(['2026-12-01', today, '2026-12-16'])
    expect(movedOverrides).toEqual([{ date: '2026-12-09', target: '2026-12-10', assignment: rest }])
    expect(resolveSchedule(source, updated)).toEqual({ kind: 'rest', source: 'override' })
    expect(resolveSchedule('2026-12-05', updated)).toEqual(resolveSchedule('2026-12-05', plan))
    for (let offset = 0; offset < 18; offset++) {
      const date = shiftLocalDate(source, offset)!
      const shifted = shiftLocalDate(date, 1)!
      expect(resolveSchedule(shifted, updated)).toEqual(resolveSchedule(date, plan))
    }
    expect(parseBackup(JSON.stringify(createBackup(updated, [], new Date()))).plan)
      .toEqual(updated)
  })

  it('uses the first effective rest and leaves the dates after it alone', () => {
    const { plan, workout } = fixture()
    plan.overrides = [
      { date: '2026-12-08', assignment: workout },
      { date: '2026-12-09', assignment: rest },
      { date: '2026-12-10', assignment: workout },
    ]
    const { schedule, end, movedOverrides } = previewScheduleShift(plan, { source, today, mode: 'next-rest' }, [])
    expect(end).toBe('2026-12-09')
    expect(movedOverrides.map(({ date, target }) => [date, target])).toEqual([
      ['2026-12-08', '2026-12-09'], ['2026-12-09', undefined],
    ])
    expect(schedule.scheduleVersions).toBe(plan.scheduleVersions)
    expect(resolveSchedule(end!, { ...plan, ...schedule })).toMatchObject({ kind: 'template', source: 'override' })
    expect(resolveSchedule('2026-12-10', { ...plan, ...schedule })).toEqual(resolveSchedule('2026-12-10', plan))
  })

  it('reports occupied dates within the selected scope and rejects a past source', () => {
    const { plan } = fixture()
    const occupied = [source, today, today, '2026-12-10']
    expect(previewScheduleShift(plan, { source, today, mode: 'next-rest' }, occupied).conflicts).toEqual([source, today])
    expect(previewScheduleShift(plan, { source, today, mode: 'ongoing' }, occupied).conflicts).toEqual([source, today, '2026-12-10'])
    expect(() => previewScheduleShift(plan, { source, today: '2026-12-08', mode: 'ongoing' }, [])).toThrow('กรุณาเลือกแผน')
  })

  it('detects the absence of a future rest or an unplanned gap', () => {
    const { plan, workout, week } = fixture()
    for (const day of Object.keys(week.days) as (keyof typeof week.days)[]) week.days[day] = workout
    expect(() => previewScheduleShift(plan, { source, today, mode: 'next-rest' }, [])).toThrow('ไม่พบวันพัก')
    plan.scheduleVersions = []
    plan.overrides = [{ date: source, assignment: workout }, { date: '2026-12-08', assignment: rest }]
    expect(() => previewScheduleShift(plan, { source, today, mode: 'next-rest' }, [])).toThrow('ยังไม่ได้จัดแผน')
    const { schedule } = previewScheduleShift(plan, { source, today, mode: 'ongoing' }, [])
    expect(resolveSchedule('2026-12-08', { ...plan, ...schedule })).toEqual({ kind: 'unplanned' })
  })
})
