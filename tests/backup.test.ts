import { describe, expect, it } from 'vitest'
import { checkBackupSize, createBackup, MAX_BACKUP_BYTES, parseBackup } from '../src/domain/backup'
import { createExamplePlan } from '../src/domain/example-plan'
import { emptyPlan } from '../src/domain/library'
import { finishSession, logSet, skipExercise, startSession } from '../src/domain/session'
import { createStarterPlan } from '../src/domain/starter-plan'
import type { DayAssignment, PlanData } from '../src/domain/types'

const now = new Date('2026-12-01T03:00:00.000Z')
const later = new Date('2026-12-01T03:30:00.000Z')
const repsPosition = { phase: 'main', itemId: 'example-set', setNumber: 1 } as const
const restore = (file: unknown) => parseBackup(JSON.stringify(file))
const file = (plan: PlanData = createExamplePlan()) => createBackup(plan, [], later)

function fullFile() {
  const plan = createStarterPlan('2026-12-01')
  plan.settings.soundEnabled = true
  plan.settings.keepScreenAwake = true
  plan.templates.find(({ id }) => id === 'elliptical')!.archived = true
  plan.overrides.push({ date: '2026-12-02', assignment: { kind: 'rest' } })
  const active = startSession(plan, now, 'completed')
  const warmup = logSet(active, { phase: 'warmup', itemId: 'elliptical-warmup', setNumber: 1 }, {
    actualDurationSeconds: 25,
  }, +now)
  const main = logSet(warmup, { phase: 'main', itemId: 'elliptical-main', setNumber: 1 }, {
    actualDurationSeconds: 110, heartRateZone: 3,
  }, +now)
  const done = skipExercise(main, { phase: 'cooldown', itemId: 'elliptical-cooldown', setNumber: 1 })
  const legacy = finishSession(logSet(startSession(createExamplePlan(), now, 'legacy'), repsPosition, { actualReps: 4 }, +now), later)
  const early = finishSession(startSession(createExamplePlan(), now, 'early'), later, 'endedEarly')
  return createBackup(plan, [finishSession(done, later), legacy, early], later)
}

describe('backup v1', () => {
  it('round-trips an activity without a time target and keeps its actual duration', () => {
    const plan = createExamplePlan()
    plan.templates[0]!.phases.main[0]!.target = { mode: 'duration' }
    const session = startSession(plan, now, 'untimed-target')
    const entry = finishSession(logSet(session, repsPosition, { actualDurationSeconds: 135 }, +now), later)
    const parsed = restore(createBackup(plan, [entry], later))
    expect(parsed.plan.templates[0]?.phases.main[0]?.target).toEqual({ mode: 'duration' })
    expect(parsed.history[0]?.results[0]).toMatchObject({ actualDurationSeconds: 135 })
  })

  it('preserves exercise rest in plans and snapshots and validates it on import', () => {
    const plan = createExamplePlan()
    const item = plan.templates[0]!.phases.main[0]!
    item.restAfterExerciseSeconds = 90
    const session = startSession(plan, now, 'exercise-rest')
    const history = finishSession(session, later, 'endedEarly')
    const parsed = restore(createBackup(plan, [history], later))
    expect(parsed.plan.templates[0]!.phases.main[0]!.restAfterExerciseSeconds).toBe(90)
    expect(parsed.history[0]!.snapshot.phases.main[0]!.restAfterExerciseSeconds).toBe(90)
    item.restAfterExerciseSeconds = -1
    expect(() => restore(file(plan))).toThrow('restAfterExerciseSeconds')
  })

  it('round-trips plan, settings and completed, skipped and early history, including deleted sources', () => {
    const original = fullFile()
    const parsed = restore(original)
    expect(JSON.parse(JSON.stringify(parsed))).toEqual(JSON.parse(JSON.stringify(original)))
    expect(parsed.plan.templates.find(({ id }) => id === 'elliptical')?.archived).toBe(true)
    expect(parsed.history[1]?.snapshot.templateId).toBe('example-workout')
    expect(parsed.plan.templates.some(({ id }) => id === 'example-workout')).toBe(false)
    expect(parsed.history[2]?.results).toEqual([])
    expect(restore({ ...original, active: { id: 'not-part-of-backup' } })).not.toHaveProperty('active')
  })

  it('retains both values when reading history recorded by an older version', () => {
    const backup = fullFile()
    const previous = backup.history[0]!
    previous.snapshot.phases.warmup[0]!.target = { mode: 'both', reps: 10, durationSeconds: 30 }
    const result = previous.results[0]!
    if (result.status !== 'done') throw new Error('Expected a completed set')
    result.actualReps = 9
    expect(restore(backup).history[0]?.results[0]).toMatchObject({ actualReps: 9, actualDurationSeconds: 25 })
  })

  it('exports an empty plan in the same schema and normalizes UTC precision for ordering', () => {
    const parsed = restore({ ...file(emptyPlan()), exportedAt: '2026-12-01T03:30:00Z' })
    expect(parsed.plan).toEqual(emptyPlan())
    expect(parsed.exportedAt).toBe('2026-12-01T03:30:00.000Z')
  })

  it('rejects malformed files, invalid size, unknown formats and unsupported versions', () => {
    expect(() => parseBackup('{"unclosed"')).toThrow('อ่าน JSON')
    expect(() => checkBackupSize(0)).toThrow('ว่าง')
    expect(() => checkBackupSize(MAX_BACKUP_BYTES + 1)).toThrow('32 MiB')
    expect(() => checkBackupSize(MAX_BACKUP_BYTES)).not.toThrow()
    expect(() => restore({ ...file(), format: 'other' })).toThrow('format')
    expect(() => restore({ ...file(), schemaVersion: 2 })).toThrow('schemaVersion')
    expect(() => restore({ ...file(), exportedAt: '2026-02-29T03:30:00Z' })).toThrow('exportedAt')
  })

  it('rejects duplicate IDs and dates, unsafe media and broken plan references with paths', () => {
    const plan = createExamplePlan()
    const { exercises, templates, scheduleVersions, overrides } = plan
    const invalid = [
      [{ ...plan, exercises: [...exercises, exercises[0]!] }, 'plan.exercises[1]'],
      [{ ...plan, exercises: [{ ...exercises[0]!, mediaUrl: 'http://example.com' }] }, 'plan.exercises[0].mediaUrl'],
      [{ ...plan, exercises: [] }, 'plan.templates[0].phases.main[0].exerciseId'],
      [{ ...plan, templates: [...templates, templates[0]!] }, 'plan.templates[1]'],
      [{ ...plan, templates: [] }, 'plan.scheduleVersions[0].days.mon.templateId'],
      [{ ...plan, settings: { ...plan.settings, vibrationEnabled: 'true' } }, 'plan.settings.vibrationEnabled'],
      [{ ...plan, scheduleVersions: [...scheduleVersions, scheduleVersions[0]!] }, 'plan.scheduleVersions[1]'],
      [{ ...plan, scheduleVersions: [{ ...scheduleVersions[0]!, days: { ...scheduleVersions[0]!.days, sun: undefined } }] },
        'plan.scheduleVersions[0].days.sun'],
      [{ ...plan, overrides: [{ date: '2026-02-29', assignment: { kind: 'rest' } }] }, 'plan.overrides[0].date'],
    ] as const
    for (const [invalidPlan, expectedPath] of invalid) {
      expect(() => restore({ ...file(), plan: invalidPlan })).toThrow(expectedPath)
    }

    const assignment: DayAssignment = { kind: 'rest' }
    overrides.push({ date: '2026-12-01', assignment }, { date: '2026-12-01', assignment })
    expect(() => restore(file(plan))).toThrow('plan.overrides[1]')
  })

  it('validates result references, target modes, skipped runs and completion against the snapshot', () => {
    const original = fullFile()
    const entry = original.history[0]!
    const [warmup, main, cooldown] = entry.results
    expect(() => restore({ ...original, history: [entry, entry] })).toThrow('history[1]')
    for (const result of [
      { ...warmup, itemId: 'missing' },
      { ...warmup, setNumber: 2 },
      { ...warmup, phase: 'cooldown' },
      { ...warmup, actualDurationSeconds: undefined },
      { ...warmup, heartRateZone: 2 },
    ]) {
      expect(() => restore({ ...original, history: [{ ...entry, results: [result, main, cooldown] }] }))
        .toThrow('history[0].results[0]')
    }
    expect(() => restore({ ...original, history: [{ ...entry, results: [warmup, warmup, cooldown] }] }))
      .toThrow('history[0].results[1]')
    expect(() => restore({ ...original, history: [{ ...entry, results: [warmup] }] }))
      .toThrow('history[0].results')
    expect(() => restore({ ...original, history: [{ ...entry, results: [warmup, main, { ...cooldown, actualReps: 1 }] }] }))
      .toThrow('history[0].results[2]')
  })
})
