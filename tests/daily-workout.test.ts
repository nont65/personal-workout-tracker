import { describe, expect, it } from 'vitest'
import { createBackup, parseBackup } from '../src/domain/backup'
import { applyEntry, emptyWorkout, moveEntry, saveDailyWorkout } from '../src/domain/daily-workout'
import { createExamplePlan } from '../src/domain/example-plan'
import { addExerciseForDay, changeLibrary } from '../src/domain/library'
import { affectsToday, applyScheduleChange, resolveSchedule } from '../src/domain/schedule'
import { previewScheduleShift } from '../src/domain/schedule-shift'
import { finishSession, startSession } from '../src/domain/session'
import type { ExercisePrescription, PlanData } from '../src/domain/types'

const date = '2026-12-14'
const tomorrow = '2026-12-15'
const rest = '2026-12-16'
const now = new Date(date + 'T03:00:00Z')
const plan = createExamplePlan()
const base = plan.templates[0]!
const first = base.phases.main[0]!
const clone = () => structuredClone(base.phases)
const item = (id: string): ExercisePrescription => ({ ...first, id })
function customize(source = plan, day = date, sets = 3) {
  const groups = clone()
  groups.main[0]!.sets = sets
  return saveDailyWorkout(source, day, base.id, groups)
}
function workout(source: PlanData, day = date) {
  const result = resolveSchedule(day, source)
  if (result.kind !== 'template') throw new Error('Missing workout')
  return result.template
}

describe('daily exercise entries', () => {
  it('isolates repeated references, preserves position on edit and appends on transfer', () => {
    const groups = clone()
    applyEntry(groups, 'main', item('second'))
    applyEntry(groups, 'main', item('third'))
    applyEntry(groups, 'warmup', item('warm'))
    const edited = { ...item('second'), sets: 4, target: { mode: 'reps' as const, reps: 7 } }
    applyEntry(groups, 'main', edited, 'main')
    expect(groups.main).toEqual([first, edited, item('third')])
    applyEntry(groups, 'warmup', edited, 'main')
    expect(groups.warmup).toEqual([item('warm'), edited])
    expect(groups.main).toEqual([first, item('third')])
    expect(base.phases.main).toEqual([first])
    expect(() => applyEntry(groups, 'main', { ...edited, exerciseId: 'other' }, 'warmup')).toThrow()
    expect(() => applyEntry(groups, 'main', { ...edited, target: { mode: 'duration', durationSeconds: 10 } }, 'warmup')).toThrow()
  })

  it('moves within boundaries and ignores entries from other phases', () => {
    const list = [first, item('second')]
    moveEntry(list, first.id, -1)
    moveEntry(list, 'second', 1)
    moveEntry(list, 'absent', 1)
    expect(list).toEqual([first, item('second')])
    moveEntry(list, first.id, 1)
    expect(list).toEqual([item('second'), first])
    moveEntry(list, first.id, -1)
    expect(list).toEqual([first, item('second')])
  })

  it('rejects empty, invalid, duplicate and stale submissions', () => {
    const save = (...main: ExercisePrescription[]) => saveDailyWorkout(plan, date, base.id, { ...clone(), main })
    expect(() => save()).toThrow(emptyWorkout)
    expect(() => save(first, first)).toThrow()
    expect(() => save({ ...first, sets: 0 })).toThrow()
    expect(() => save({ ...first, restSeconds: -1 })).toThrow()
    expect(() => save({ ...first, target: { mode: 'duration' } })).toThrow()
    expect(() => save({ ...first, target: { mode: 'reps', reps: 0 } })).toThrow()
    expect(() => saveDailyWorkout(plan, date, 'missing', clone())).toThrow()
  })

  it('preserves legacy targets on reorder and measures both as duration in new sessions', () => {
    const source = createExamplePlan()
    const groups = source.templates[0]!.phases
    groups.main[0]!.target = { mode: 'both', reps: 5 }
    const draft = structuredClone(groups)
    applyEntry(draft, 'main', item('extra'))
    const saved = saveDailyWorkout(source, date, base.id, draft)
    expect(workout(saved).phases.main[0]!.target).toEqual({ mode: 'both', reps: 5 })
    expect(startSession(saved, now, 'new').snapshot.phases.main[0]!.target.mode).toBe('duration')
  })
})

describe('daily assignment lifecycle', () => {
  it('isolates saved lists from later template edits, other dates and existing history', () => {
    const source = createExamplePlan()
    const history = finishSession(startSession(source, now, 'a'), now, 'endedEarly')
    const saved = customize(source)
    expect(saved.templates).toEqual(plan.templates)
    expect(saved.exercises).toEqual(plan.exercises)
    expect(saved.scheduleVersions).toEqual(plan.scheduleVersions)
    expect(workout(saved, tomorrow)).toEqual(base)
    const second = startSession(saved, now, 'b')
    expect(second.snapshot.phases.main[0]!.sets).toBe(3)
    expect(history.snapshot.phases.main[0]!.sets).toBe(1)
    const updated = changeLibrary(saved, { kind: 'save-template', mode: 'edit', template: {
      ...base, phases: { ...clone(), main: [first, item('extra')] },
    } }, () => 'unused')
    expect(workout(updated).phases.main).toHaveLength(1)
    const reset = saveDailyWorkout(updated, date, base.id, updated.templates[0]!.phases)
    expect(reset.overrides).toEqual([])
    expect(workout(reset).phases.main).toHaveLength(2)
  })

  it('keeps a legacy dated copy selected on reset and never guesses its parent', () => {
    let id = 0
    const old = addExerciseForDay(plan, date, 'main', first, () => String(++id))
    const copy = workout(old)
    const saved = saveDailyWorkout(old, date, copy.id, clone())
    const reset = saveDailyWorkout(saved, date, copy.id, copy.phases)
    expect(reset).toEqual(old)
  })

  it('keeps a selected assignment after permanent change, clears only on replacement', () => {
    const saved = customize()
    const permanent = applyScheduleChange(saved, { kind: 'permanent', date, effectiveFrom: date, assignment: { kind: 'rest' } })
    expect(workout(permanent).phases.main[0]!.sets).toBe(3)
    expect(workout(saveDailyWorkout(permanent, date, base.id, clone()))).toEqual(base)
    const same = applyScheduleChange(saved, { kind: 'daily', date, assignment: { kind: 'template', templateId: base.id } })
    expect(same).toEqual(saved)
    const replaced = applyScheduleChange(saved, { kind: 'daily', date, assignment: { kind: 'rest' } })
    expect(replaced.overrides[0]?.customization).toBeUndefined()
    expect(applyScheduleChange(saved, { kind: 'clear', date })).toEqual(plan)
    expect(affectsToday(saved, { kind: 'clear', date }, date)).toBe(true)
    expect(affectsToday(saved, { kind: 'permanent', date, effectiveFrom: date, assignment: { kind: 'rest' } }, date)).toBe(true)
    expect(affectsToday(plan, { kind: 'permanent', date, effectiveFrom: date, assignment: { kind: 'rest' } }, date)).toBe(true)
  })

  it.each(['ongoing', 'next-rest'] as const)('moves the entire customized queue and preserves conflicts in %s', mode => {
    const source = applyScheduleChange(customize(customize(), tomorrow, 4), { kind: 'daily', date: rest, assignment: { kind: 'rest' } })
    const action = { source: date, today: tomorrow, mode }
    const preview = previewScheduleShift(source, action, [])
    const moved = { ...source, ...preview.schedule }
    expect(resolveSchedule(date, moved).kind).toBe('rest')
    expect(workout(moved, tomorrow).phases.main[0]!.sets).toBe(3)
    expect(workout(moved, rest).phases.main[0]!.sets).toBe(4)
    expect(previewScheduleShift(source, action, [tomorrow]).conflicts).toEqual([tomorrow])
    expect(workout(source, tomorrow).phases.main[0]!.sets).toBe(4)
  })

  it('protects library references and zones used only by custom exercises', () => {
    const source = createExamplePlan()
    source.exercises.push({ id: 'cardio', name: 'Bike', kind: 'cardio', instructions: '' })
    const groups = clone()
    groups.cooldown.push({ ...item('bike'), exerciseId: 'cardio', preferredZones: { min: 1, max: 2 },
      target: { mode: 'duration', durationSeconds: 25 } })
    const saved = saveDailyWorkout(source, date, base.id, groups)
    expect(startSession(saved, now, 'timed').snapshot.phases.cooldown[0]?.target).toEqual({ mode: 'duration', durationSeconds: 25 })
    expect(() => changeLibrary(saved, { kind: 'remove-exercise', id: 'cardio' }, () => '')).toThrow()
    expect(() => changeLibrary(saved, { kind: 'save-exercise', mode: 'edit', exercise: {
      ...source.exercises[1]!, kind: 'movement',
    } }, () => '')).toThrow()
  })

  it('round-trips v2, retains v1 and rejects malformed customizations', () => {
    const saved = customize()
    const file = createBackup(saved, [], now)
    expect(createBackup(plan, [], now).schemaVersion).toBe(1)
    expect(file.schemaVersion).toBe(2)
    expect(parseBackup(JSON.stringify(file)).plan).toEqual(saved)
    expect(() => parseBackup(JSON.stringify({ ...file, schemaVersion: 1 }))).toThrow()
    const override = saved.overrides[0]!
    override.customization!.phases.main = []
    expect(() => parseBackup(JSON.stringify(file))).toThrow()
    override.customization!.phases.main = [first, first]
    expect(() => parseBackup(JSON.stringify(file))).toThrow()
    override.customization!.phases.main = [first]
    override.assignment = { kind: 'rest' }
    expect(() => parseBackup(JSON.stringify(file))).toThrow()
  })
})
