import { phases, singleTarget } from './types'
import { localDateAt } from './local-date'
import { resolveSchedule } from './schedule'
import { changeRestTimer, type RestTimer, type TimerAction } from './rest-timer'
import { formatDuration } from './duration-format'
import type { ExerciseDefinition, ExercisePrescription, HeartRateZone, Id, LocalDate, Phase, PlanData, Target, WorkoutTemplate } from './types'

interface SessionExerciseSnapshot extends Omit<ExercisePrescription, 'id' | 'notes'> {
  itemId: Id
  name: string
  kind: ExerciseDefinition['kind']
  instructions: string
  exerciseNotes?: string
  prescriptionNotes?: string
  mediaUrl?: string
}

interface SessionSnapshot {
  templateId: Id
  templateName: string
  source: 'weekly' | 'override'
  phases: Record<Phase, SessionExerciseSnapshot[]>
}

export interface SetPosition {
  phase: Phase
  itemId: Id
  setNumber: number
}

export interface ActualSet {
  actualReps?: number
  actualDurationSeconds?: number
  heartRateZone?: number
}

export type SetResult = SetPosition & (
  | { status: 'done'; actualReps?: number; actualDurationSeconds?: number; heartRateZone?: HeartRateZone }
  | { status: 'skipped' }
)

interface SessionData {
  id: Id
  plannedDate: LocalDate
  startedAt: string
  snapshot: SessionSnapshot
  results: SetResult[]
}

type WorkingSession = SessionData & { step: 'working'; current: SetPosition }
type RestingSession = SessionData & { step: 'rest'; next: SetPosition; timer: RestTimer; restKind?: 'set' | 'exercise' }
type ReadySession = SessionData & { step: 'readyToFinish' }
export type ActiveSession = WorkingSession | RestingSession | ReadySession

export interface HistoryEntry extends SessionData {
  finishedAt: string
  outcome: 'completed' | 'endedEarly'
}

export class SessionError extends Error {}

export function supportsSession(template: WorkoutTemplate, exercises: ExerciseDefinition[]): boolean {
  const items = phases.flatMap((phase) => template.phases[phase])
  return items.length > 0 && items.every((item) =>
    exercises.some((exercise) => exercise.id === item.exerciseId),
  )
}

export function startSession(plan: PlanData, now: Date, id: Id): ActiveSession {
  const plannedDate = localDateAt(now)
  const resolution = resolveSchedule(plannedDate, plan)
  if (resolution.kind !== 'template' || !supportsSession(resolution.template, plan.exercises)) {
    throw new SessionError('แผนวันนี้ไม่พร้อมเริ่มเซสชัน')
  }

  const template = resolution.template
  const snapshotPhases: SessionSnapshot['phases'] = { warmup: [], main: [], cooldown: [] }
  let current: SetPosition | undefined

  for (const phase of phases) {
    for (const item of template.phases[phase]) {
      const exercise = plan.exercises.find((entry) => entry.id === item.exerciseId)
      if (!exercise) throw new Error('ไม่พบข้อมูลท่าออกกำลังกาย')

      snapshotPhases[phase].push({
        itemId: item.id,
        exerciseId: item.exerciseId,
        name: exercise.name,
        kind: exercise.kind,
        instructions: exercise.instructions,
        exerciseNotes: exercise.notes,
        prescriptionNotes: item.notes,
        mediaUrl: exercise.mediaUrl,
        sets: item.sets,
        target: { ...singleTarget(item.target) },
        restSeconds: item.restSeconds,
        restAfterExerciseSeconds: item.restAfterExerciseSeconds,
        preferredZones: item.preferredZones && { ...item.preferredZones },
      })
      current ??= { phase, itemId: item.id, setNumber: 1 }
    }
  }

  if (!current) throw new Error('แผนวันนี้ไม่มีท่าออกกำลังกาย')

  return {
    id,
    plannedDate,
    startedAt: now.toISOString(),
    snapshot: { templateId: template.id, templateName: template.name, source: resolution.source, phases: snapshotPhases },
    results: [],
    step: 'working',
    current,
  }
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function samePosition(a: SetPosition, b: SetPosition): boolean {
  return a.phase === b.phase && a.itemId === b.itemId && a.setNumber === b.setNumber
}

export function exerciseAt(snapshot: SessionSnapshot, position: SetPosition) {
  return snapshot.phases[position.phase].find((item) => item.itemId === position.itemId)
}

export function validateActualSet(exercise: SessionExerciseSnapshot, actual: ActualSet) {
  const { actualReps, actualDurationSeconds, heartRateZone } = actual
  if (exercise.target.mode !== 'duration' ? !isPositiveInteger(actualReps) : actualReps !== undefined) {
    return 'กรุณากรอกจำนวนครั้งเป็นจำนวนเต็มบวกเฉพาะท่าที่มีเป้าหมายจำนวนครั้ง'
  }
  if (exercise.target.mode !== 'reps' ? !isPositiveInteger(actualDurationSeconds) : actualDurationSeconds !== undefined) {
    return 'กรุณากรอกเวลาที่ทำจริงเป็นจำนวนเต็มบวกเฉพาะท่าที่มีเป้าหมายเวลา'
  }
  if (heartRateZone !== undefined && (exercise.kind !== 'cardio' || !isPositiveInteger(heartRateZone) || heartRateZone > 5)) {
    return 'โซน 1–5 ใช้ได้เฉพาะกับท่าคาร์ดิโอ'
  }
}

function requireWorking(session: ActiveSession, position: SetPosition): asserts session is WorkingSession {
  if (session.step !== 'working' || !samePosition(session.current, position)) {
    throw new SessionError('เซ็ตนี้ไม่พร้อมบันทึก กรุณาตรวจความคืบหน้าล่าสุด')
  }
}

function beforeSet(data: SessionData, next: SetPosition, seconds: number, restKind: 'set' | 'exercise', now: number): ActiveSession {
  if (seconds <= 0) return { ...data, step: 'working', current: next }
  const idle: RestTimer = { status: 'idle', durationMs: seconds * 1000 }
  const timer = changeRestTimer(idle, {
    kind: 'start', now, runId: `${restKind}-rest-${data.results.length}`,
  })
  return { ...data, step: 'rest', next, restKind, timer }
}

function afterExercise(data: SessionData, position: SetPosition, rest?: { seconds: number; now: number }): ActiveSession {
  const remainingPhases = phases.slice(phases.indexOf(position.phase))
  for (const phase of remainingPhases) {
    const items = data.snapshot.phases[phase]
    const index = phase === position.phase ? items.findIndex((item) => item.itemId === position.itemId) + 1 : 0
    const next = items[index]
    if (!next) continue
    const nextPosition = { phase, itemId: next.itemId, setNumber: 1 }
    return rest
      ? beforeSet(data, nextPosition, rest.seconds, 'exercise', rest.now)
      : { ...data, step: 'working', current: nextPosition }
  }
  return { ...data, step: 'readyToFinish' }
}

export function logSet(session: ActiveSession, position: SetPosition, actual: ActualSet, now: number): ActiveSession {
  requireWorking(session, position)
  const item = exerciseAt(session.snapshot, position)
  if (!item) throw new SessionError('ไม่พบรายละเอียดของเซ็ตที่กำลังทำ')
  const validation = validateActualSet(item, actual)
  if (validation) throw new SessionError(validation)

  const { step, current, ...data } = session
  const { actualReps, actualDurationSeconds, heartRateZone } = actual
  data.results = [...data.results, {
    ...current, status: 'done',
    ...(actualReps === undefined ? {} : { actualReps }),
    ...(actualDurationSeconds === undefined ? {} : { actualDurationSeconds }),
    ...(heartRateZone === undefined ? {} : { heartRateZone: heartRateZone as HeartRateZone }),
  }]
  if (current.setNumber === item.sets) return afterExercise(data, current, { seconds: item.restAfterExerciseSeconds ?? 0, now })

  const next = { ...current, setNumber: current.setNumber + 1 }
  return beforeSet(data, next, item.restSeconds, 'set', now)
}

export function skipExercise(session: ActiveSession, position: SetPosition): ActiveSession {
  requireWorking(session, position)
  const item = exerciseAt(session.snapshot, position)
  if (!item) throw new SessionError('ไม่พบรายละเอียดของเซ็ตที่กำลังทำ')

  const { step, current, ...data } = session
  const skipped = Array.from({ length: item.sets - current.setNumber + 1 }, (_, index): SetResult =>
    ({ ...current, setNumber: current.setNumber + index, status: 'skipped' }),
  )
  return afterExercise({ ...data, results: [...data.results, ...skipped] }, current)
}

export function skipRest(session: ActiveSession, position: SetPosition): ActiveSession {
  if (session.step !== 'rest' || !samePosition(session.next, position)) {
    throw new SessionError('ช่วงพักนี้เปลี่ยนแล้ว กรุณาตรวจความคืบหน้าล่าสุด')
  }
  const { step, timer, next, restKind, ...data } = session
  return { ...data, step: 'working', current: next }
}

export function updateSessionTimer(session: ActiveSession, position: SetPosition, action: TimerAction): ActiveSession {
  if (session.step !== 'rest' || !samePosition(session.next, position)) {
    throw new SessionError('ช่วงพักนี้เปลี่ยนแล้ว กรุณาตรวจความคืบหน้าล่าสุด')
  }
  const timer = changeRestTimer(session.timer, action)
  return timer === session.timer ? session : { ...session, timer }
}

export function finishSession(session: ActiveSession, now: Date, outcome: HistoryEntry['outcome'] = 'completed'): HistoryEntry {
  if ((session.step === 'readyToFinish') !== (outcome === 'completed')) {
    throw new SessionError('กรุณาเลือกวิธีจบให้ตรงกับความคืบหน้าล่าสุด')
  }
  const { id, plannedDate, startedAt, snapshot, results } = session
  return { id, plannedDate, startedAt, snapshot, results, finishedAt: now.toISOString(), outcome }
}

export function formatTarget(target: Target): string {
  if (target.mode === 'reps') return `${target.reps} ครั้ง`
  const time = target.durationSeconds === undefined ? 'ยังไม่ได้กำหนดเวลา' : formatDuration(target.durationSeconds)
  return target.mode === 'duration' ? time : `${target.reps} ครั้ง / ${time}`
}

export function formatSetResult(result: SetResult): string {
  if (result.status === 'skipped') return 'ข้ามแล้ว'
  const values = []
  if (result.actualReps !== undefined) values.push(`${result.actualReps} ครั้ง`)
  if (result.actualDurationSeconds !== undefined) values.push(formatDuration(result.actualDurationSeconds))
  if (result.heartRateZone !== undefined) values.push(`โซน ${result.heartRateZone}`)
  return values.join(' / ')
}

export function exerciseProgress({ snapshot, results }: Pick<SessionData, 'snapshot' | 'results'>) {
  // Snapshot item IDs identify prescriptions, even when they reference the same exercise.
  const lastResult = new Map(results.map((result) => [result.itemId, result]))
  const items = phases.flatMap((phase) => snapshot.phases[phase])
  let completed = 0
  let skipped = 0
  let partial = 0
  for (const item of items) {
    const result = lastResult.get(item.itemId)
    if (result?.setNumber === item.sets) {
      if (result.status === 'skipped') skipped++
      else completed++
    } else if (result) partial++
  }
  return { total: items.length, completed, skipped, partial, handled: completed + skipped }
}
