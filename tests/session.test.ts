import { describe, expect, it } from 'vitest'
import { createExamplePlan } from '../src/domain/example-plan'
import { exerciseProgress, finishSession, logSet, skipExercise, skipRest, startSession } from '../src/domain/session'

it('starts both kinds of rest automatically with their configured durations', () => {
  const plan = createExamplePlan()
  const template = plan.templates[0]!
  const first = template.phases.main[0]!
  Object.assign(first, { sets: 2, restSeconds: 60, restAfterExerciseSeconds: 90 })
  template.phases.cooldown.push({ ...first, id: 'next-exercise', sets: 1 })
  const session = startSession(plan, new Date('2026-12-02T02:00:00Z'), 'separate-rests')
  const setOne = { phase: 'main', itemId: first.id, setNumber: 1 } as const
  const setTwo = { ...setOne, setNumber: 2 }
  const next = { phase: 'cooldown', itemId: 'next-exercise', setNumber: 1 } as const
  const actual = { actualReps: 5 }

  const betweenSets = logSet(session, setOne, actual, +now)
  expect(betweenSets).toMatchObject({
    step: 'rest', restKind: 'set', next: setTwo,
    timer: { status: 'running', durationMs: 60_000, deadlineMs: +now + 60_000 },
  })
  const betweenExercises = logSet(skipRest(betweenSets, setTwo), setTwo, actual, +now)
  expect(betweenExercises).toMatchObject({
    step: 'rest', restKind: 'exercise', next,
    timer: { status: 'running', durationMs: 90_000, deadlineMs: +now + 90_000 },
  })
  expect(logSet(skipRest(structuredClone(betweenExercises), next), next, actual, +now)).toMatchObject({ step: 'readyToFinish' })
  expect(skipExercise(session, setOne)).toMatchObject({ step: 'working', current: next })
})

const now = new Date('2026-11-29T17:00:00Z')
const position = { phase: 'main', itemId: 'example-set', setNumber: 1 } as const

describe('workout session', () => {
  it('takes a snapshot that is independent of the source plan', () => {
    const plan = createExamplePlan()
    const exercise = plan.exercises[0]!
    const template = plan.templates[0]!
    const item = template.phases.main[0]!
    exercise.notes = 'Exercise note'
    item.notes = 'Prescription note'
    item.preferredZones = { min: 1, max: 2 }
    const snapshot = startSession(plan, now, 'session-1').snapshot

    exercise.name = 'Renamed exercise'
    template.name = 'Renamed template'
    if (item.target.mode === 'reps') item.target.reps = 10
    item.preferredZones.max = 3

    expect(snapshot.templateName).toBe('แผนออกกำลังกายตัวอย่าง')
    expect(snapshot.phases.main[0]).toMatchObject({
      name: 'ยกแขนด้านหน้า',
      target: { mode: 'reps', reps: 5 },
      exerciseNotes: 'Exercise note',
      prescriptionNotes: 'Prescription note',
      preferredZones: { min: 1, max: 2 },
    })
  })

  it.each([0, -1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1])('rejects invalid reps %s', (reps) => {
    const session = startSession(createExamplePlan(), now, 'session-1')

    expect(() => logSet(session, position, { actualReps: reps }, +now)).toThrow()
    expect(session.results).toEqual([])
  })

  it('only finishes after recording the expected set', () => {
    const session = startSession(createExamplePlan(), now, 'session-1')
    expect(() => finishSession(session, now)).toThrow()
    expect(() => logSet(session, { ...position, setNumber: 2 }, { actualReps: 3 }, +now)).toThrow()

    const logged = logSet(session, position, { actualReps: 3 }, +now)
    expect(logged.step).toBe('readyToFinish')
    expect(() => logSet(logged, position, { actualReps: 3 }, +now)).toThrow()

    const finishedAt = new Date('2026-11-29T17:01:00Z')
    expect(finishSession(logged, finishedAt)).toEqual({
      id: session.id,
      plannedDate: '2026-11-30',
      startedAt: now.toISOString(),
      snapshot: session.snapshot,
      results: [{ ...position, status: 'done', actualReps: 3 }],
      outcome: 'completed',
      finishedAt: finishedAt.toISOString(),
    })
  })
})

function guidedPlan() {
  const plan = createExamplePlan()
  const workout = plan.templates[0]!
  const exercise = plan.exercises[0]!
  workout.phases.warmup = [{
    id: 'warmup-set', exerciseId: exercise.id, sets: 1, restSeconds: 0,
    target: { mode: 'both', reps: 3, durationSeconds: 15 },
  }]
  workout.phases.main[0]!.sets = 3
  workout.phases.main[0]!.restSeconds = 20
  plan.exercises.push({ ...exercise, id: 'cardio', kind: 'cardio' })
  workout.phases.main.push({
    id: 'cardio-set', exerciseId: 'cardio', sets: 1, restSeconds: 40,
    target: { mode: 'duration', durationSeconds: 45 }, preferredZones: { min: 1, max: 2 },
  })
  workout.phases.cooldown = [{
    id: 'cooldown-set', exerciseId: exercise.id, sets: 2, restSeconds: 0,
    target: { mode: 'duration', durationSeconds: 15 },
  }]
  return plan
}

const warmup = { phase: 'warmup', itemId: 'warmup-set', setNumber: 1 } as const
const cardio = { phase: 'main', itemId: 'cardio-set', setNumber: 1 } as const
const cooldown = { phase: 'cooldown', itemId: 'cooldown-set', setNumber: 1 } as const

it('traverses exercises and phases, inserting rest only between sets of the same exercise', () => {
  const started = startSession(guidedPlan(), now, 'guided')
  expect(started).toMatchObject({ step: 'working', current: warmup })
  expect(started.snapshot.phases.warmup[0]?.target).toEqual({ mode: 'duration', durationSeconds: 15 })
  const main = logSet(started, warmup, { actualDurationSeconds: 20 }, +now)
  expect(main).toMatchObject({ step: 'working', current: position })
  const rest = logSet(main, position, { actualReps: 7 }, +now)
  const setTwo = { ...position, setNumber: 2 }
  expect(rest).toMatchObject({ step: 'rest', next: setTwo, timer: { status: 'running', durationMs: 20_000, deadlineMs: +now + 20_000 } })
  expect(() => skipRest(rest, position)).toThrow()
  expect(() => logSet(rest, setTwo, { actualReps: 8 }, +now)).toThrow()
  const working = skipRest(rest, setTwo)
  expect(() => logSet(working, position, { actualReps: 99 }, +now)).toThrow()

  const nextExercise = skipExercise(working, setTwo)
  expect(nextExercise).toMatchObject({ step: 'working', current: cardio })
  expect(nextExercise.results).toEqual([
    { ...warmup, status: 'done', actualDurationSeconds: 20 },
    { ...position, status: 'done', actualReps: 7 },
    { ...setTwo, status: 'skipped' },
    { ...setTwo, setNumber: 3, status: 'skipped' },
  ])
  const nextPhase = logSet(nextExercise, cardio, { actualDurationSeconds: 41, heartRateZone: 5 }, +now)
  expect(nextPhase).toMatchObject({ step: 'working', current: cooldown })
  const lastSet = logSet(nextPhase, cooldown, { actualDurationSeconds: 12 }, +now)
  expect(lastSet).toMatchObject({ step: 'working', current: { ...cooldown, setNumber: 2 } })
  const ready = logSet(lastSet, { ...cooldown, setNumber: 2 }, { actualDurationSeconds: 16 }, +now)
  expect(ready).toMatchObject({ step: 'readyToFinish' })
  expect(finishSession(ready, now).results).toHaveLength(7)
})

it('validates mode-specific fields and zones, and accepts a blank zone for cardio', () => {
  const started = startSession(guidedPlan(), now, 'guided')
  expect(() => logSet(started, warmup, {}, +now)).toThrow('เวลา')
  expect(() => logSet(started, warmup, { actualDurationSeconds: 1, heartRateZone: 2 }, +now)).toThrow('คาร์ดิโอ')
  const main = skipExercise(started, warmup)
  expect(() => logSet(main, position, { actualReps: 1, actualDurationSeconds: 1 }, +now)).toThrow('เวลา')
  const cardioStep = skipExercise(main, position)
  expect(() => logSet(cardioStep, cardio, { actualDurationSeconds: -1 }, +now)).toThrow('เวลา')
  expect(() => logSet(cardioStep, cardio, { actualDurationSeconds: 1, heartRateZone: 6 }, +now)).toThrow('โซน')
  expect(logSet(cardioStep, cardio, { actualDurationSeconds: 1 }, +now).results.at(-1))
    .toEqual({ ...cardio, status: 'done', actualDurationSeconds: 1 })
})

it('keeps unattempted sets out of an early result, including when ending during rest', () => {
  const started = startSession(guidedPlan(), now, 'guided')
  expect(finishSession(started, now, 'endedEarly')).toMatchObject({ outcome: 'endedEarly', results: [] })
  const main = skipExercise(started, warmup)
  const paused = logSet(main, position, { actualReps: 5 }, +now)
  expect(finishSession(paused, now, 'endedEarly')).toMatchObject({
    outcome: 'endedEarly',
    results: [{ ...warmup, status: 'skipped' }, { ...position, status: 'done', actualReps: 5 }],
  })
  expect(finishSession(paused, now, 'endedEarly')).not.toHaveProperty('timer')
})

it('can complete a workout after explicitly skipping every exercise', () => {
  let session = startSession(guidedPlan(), now, 'guided')
  while (session.step === 'working') session = skipExercise(session, session.current)
  expect(session.step).toBe('readyToFinish')
  expect(finishSession(session, now).results.map(({ status }) => status)).toEqual(Array(7).fill('skipped'))
})

it('counts snapshot exercises only when their last set is saved or skipped', () => {
  const plan = createExamplePlan()
  const first = plan.templates[0]!.phases.main[0]!
  first.sets = 3
  plan.templates[0]!.phases.main.push({ ...first, id: 'same-exercise-again', sets: 1 })
  const initial = startSession(plan, now, 'exercise-progress')
  const partial = logSet(initial, position, { actualReps: 5 }, +now)

  expect(exerciseProgress(partial)).toEqual({ total: 2, completed: 0, skipped: 0, partial: 1, handled: 0 })
  const restored = structuredClone(partial)
  const skipped = skipExercise(restored, { ...position, setNumber: 2 })
  expect(exerciseProgress(skipped)).toEqual({ total: 2, completed: 0, skipped: 1, partial: 0, handled: 1 })
  const completed = logSet(skipped, { ...position, itemId: 'same-exercise-again' }, { actualReps: 5 }, +now)
  expect(exerciseProgress(completed)).toEqual({ total: 2, completed: 1, skipped: 1, partial: 0, handled: 2 })
})
