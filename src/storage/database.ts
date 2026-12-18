import { localDateAt } from '../domain/local-date'
import { occupiedScheduleDates, previewScheduleShift, type ScheduleFields, type ScheduleShift } from '../domain/schedule-shift'
import { finishSession, logSet, skipExercise, skipRest, startSession, updateSessionTimer, type ActiveSession, type ActualSet, type HistoryEntry, type SetPosition } from '../domain/session'
import { addExerciseForDay, changeLibrary, emptyPlan, type LibraryCommand } from '../domain/library'
import { activeRestriction, saveDailyWorkout } from '../domain/daily-workout'
import { affectsToday, applyScheduleChange, ScheduleError, type ScheduleChange } from '../domain/schedule'
import { BackupError, type WorkoutBackup } from '../domain/backup'
import type { TimerAction } from '../domain/rest-timer'
import type { ExercisePrescription, Id, LocalDate, Phase, PlanData, Settings, WorkoutTemplate } from '../domain/types'

const databaseName = 'personal-workout-tracker'
const singletonKey = 'current'
const storeNames = ['meta', 'plan', 'active', 'history']
const revisionKey = 'revision'

export interface WorkoutState {
  revision: number
  plan: PlanData | undefined
  active: ActiveSession | undefined
  history: HistoryEntry[]
}

export type WorkoutCommand =
  | { kind: 'restore'; backup: WorkoutBackup; mode: 'plan' | 'full' }
  | { kind: 'library'; action: LibraryCommand }
  | { kind: 'schedule'; action: ScheduleChange }
  | { kind: 'customize'; date: LocalDate; templateId: Id; phases: WorkoutTemplate['phases'] }
  | { kind: 'add-today-exercise'; date: LocalDate; phase: Phase; exercise: Omit<ExercisePrescription, 'id'> }
  | { kind: 'shift-schedule'; action: ScheduleShift }
  | { kind: 'undo-schedule-shift'; schedule: ScheduleFields }
  | { kind: 'settings'; preferences: Pick<Settings, 'keepScreenAwake' | 'soundEnabled' | 'vibrationEnabled'> }
  | { kind: 'seed'; plan: PlanData }
  | { kind: 'start'; id: Id; now: Date }
  | { kind: 'log'; id: Id; position: SetPosition; actual: ActualSet }
  | { kind: 'skip-exercise' | 'skip-rest'; id: Id; position: SetPosition }
  | { kind: 'rest-timer'; id: Id; position: SetPosition; action: TimerAction }
  | { kind: 'finish'; id: Id; now: Date; outcome: HistoryEntry['outcome'] }
  | { kind: 'discard'; id: Id }

export class StaleWorkoutState extends Error {}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export function openWorkoutDatabase(): Promise<IDBDatabase> {
  const request = indexedDB.open(databaseName, 2)
  return new Promise((resolve, reject) => {
    let blocked = false
    request.onupgradeneeded = event => {
      // Version 2 excludes older writers that cannot preserve customization. Stores are unchanged.
      if (event.oldVersion !== 0) return
      const db = request.result
      db.createObjectStore('meta').add(0, revisionKey)
      db.createObjectStore('plan')
      db.createObjectStore('active')
      db.createObjectStore('history', { keyPath: 'id' }).createIndex('finishedAt', 'finishedAt')
    }
    request.onblocked = () => {
      blocked = true
      reject(new Error('กรุณาปิดแท็บอื่นของแอปแล้วลองเปิดข้อมูลอีกครั้ง'))
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      if (blocked) db.close()
      else resolve(db)
    }
    request.onerror = () => reject(request.error)
  })
}

async function runTransaction<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  operation: (tx: IDBTransaction) => Promise<T>,
): Promise<T> {
  const tx = db.transaction(storeNames, mode)
  const committed = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? new Error('การบันทึกถูกยกเลิก'))
  })
  const result = operation(tx).catch((error: unknown) => {
    try {
      tx.abort()
    } catch {
      // A failed request can already have aborted the transaction.
    }
    throw error
  })
  const [value] = await Promise.all([result, committed])
  return value
}

async function readState(tx: IDBTransaction): Promise<WorkoutState> {
  const [revision, plan, active, history] = await Promise.all([
    requestResult<number>(tx.objectStore('meta').get(revisionKey)),
    requestResult<PlanData | undefined>(tx.objectStore('plan').get(singletonKey)),
    requestResult<ActiveSession | undefined>(tx.objectStore('active').get(singletonKey)),
    requestResult<HistoryEntry[]>(tx.objectStore('history').index('finishedAt').getAll()),
  ])
  return { revision, plan, active, history: history.reverse() }
}

export function readWorkoutState(db: IDBDatabase): Promise<WorkoutState> {
  return runTransaction(db, 'readonly', readState)
}

export function readActiveWorkout(db: IDBDatabase): Promise<boolean> {
  return runTransaction(db, 'readonly', async (tx) =>
    !!(await requestResult(tx.objectStore('active').get(singletonKey))),
  )
}

export function writeWorkoutState(
  db: IDBDatabase,
  expectedRevision: number,
  command: WorkoutCommand,
): Promise<WorkoutState> {
  return runTransaction(db, 'readwrite', async (tx) => {
    const meta = tx.objectStore('meta')
    const planStore = tx.objectStore('plan')
    const activeStore = tx.objectStore('active')
    const history = tx.objectStore('history')

    if (command.kind === 'finish' && await requestResult(history.get(command.id))) {
      return readState(tx)
    }

    const revision = await requestResult<number>(meta.get(revisionKey))
    if (revision !== expectedRevision) throw new StaleWorkoutState()

    if (command.kind === 'seed') {
      if (await requestResult(planStore.get(singletonKey))) return readState(tx)
      planStore.add(command.plan, singletonKey)
    } else if (command.kind === 'library' || command.kind === 'schedule') {
      const plan = await requestResult<PlanData | undefined>(planStore.get(singletonKey)) ?? emptyPlan()
      if (command.kind === 'schedule' && affectsToday(plan, command.action, localDateAt(new Date()))
        && await requestResult(activeStore.get(singletonKey))) throw new ScheduleError(activeRestriction)
      const updated = command.kind === 'library'
        ? changeLibrary(plan, command.action, () => crypto.randomUUID())
        : applyScheduleChange(plan, command.action)
      planStore.put(updated, singletonKey)
    } else if (command.kind === 'add-today-exercise' || command.kind === 'customize') {
      if (command.date !== localDateAt(new Date())) throw new ScheduleError('วันที่เปลี่ยนแล้ว กรุณาเปิดหน้าวันนี้ใหม่')
      if (await requestResult(activeStore.get(singletonKey))) {
        throw new ScheduleError(activeRestriction)
      }
      const plan = await requestResult<PlanData | undefined>(planStore.get(singletonKey)) ?? emptyPlan()
      const updated = command.kind === 'customize'
        ? saveDailyWorkout(plan, command.date, command.templateId, command.phases)
        : addExerciseForDay(plan, command.date, command.phase, command.exercise, () => crypto.randomUUID())
      planStore.put(updated, singletonKey)
    } else if (command.kind === 'shift-schedule') {
      const current = await readState(tx)
      if (localDateAt(new Date()) !== command.action.today) {
        throw new ScheduleError('วันที่เปลี่ยนแล้ว กรุณาเปิดตัวอย่างใหม่')
      }
      if (!current.plan) throw new ScheduleError('ยังไม่มีแผนให้เลื่อน')
      if (current.active && command.action.source <= command.action.today) throw new ScheduleError(activeRestriction)
      const result = previewScheduleShift(current.plan, command.action, occupiedScheduleDates(current))
      if (result.conflicts.length) throw new ScheduleError('มีเซสชันอยู่ในช่วงที่จะเลื่อน กรุณาตรวจวันที่ในตัวอย่าง')
      planStore.put({ ...current.plan, ...result.schedule }, singletonKey)
    } else if (command.kind === 'undo-schedule-shift') {
      const plan = await requestResult<PlanData | undefined>(planStore.get(singletonKey))
      if (!plan) throw new ScheduleError('ไม่พบแผนที่จะย้อนการเลื่อน')
      planStore.put({ ...plan, ...command.schedule }, singletonKey)
    } else if (command.kind === 'settings') {
      const plan = await requestResult<PlanData | undefined>(planStore.get(singletonKey)) ?? emptyPlan()
      planStore.put({ ...plan, settings: { ...plan.settings, ...command.preferences } }, singletonKey)
    } else if (command.kind === 'restore') {
      if (await requestResult(activeStore.get(singletonKey))) {
        throw new BackupError('จบหรือยกเลิกเซสชันค้างก่อนนำเข้าข้อมูล')
      }
      if (command.mode === 'full') {
        planStore.put(command.backup.plan, singletonKey)
        history.clear()
        for (const entry of command.backup.history) history.add(entry)
      } else {
        const plan = await requestResult<PlanData | undefined>(planStore.get(singletonKey))
        const settings = plan?.settings ?? emptyPlan().settings
        planStore.put({ ...command.backup.plan, settings }, singletonKey)
      }
    } else {
      const active = await requestResult<ActiveSession | undefined>(activeStore.get(singletonKey))
      if (command.kind === 'start') {
        if (active) throw new Error('มีเซสชันที่กำลังทำอยู่')
        const plan = await requestResult<PlanData | undefined>(planStore.get(singletonKey))
        if (!plan) throw new Error('ยังไม่มีแผนสำหรับวันนี้')
        activeStore.add(startSession(plan, command.now, command.id), singletonKey)
      } else {
        if (active?.id !== command.id) throw new StaleWorkoutState()
        switch (command.kind) {
          case 'log':
            activeStore.put(logSet(active, command.position, command.actual, Date.now()), singletonKey)
            break
          case 'skip-exercise':
            activeStore.put(skipExercise(active, command.position), singletonKey)
            break
          case 'skip-rest':
            activeStore.put(skipRest(active, command.position), singletonKey)
            break
          case 'rest-timer': {
            const next = updateSessionTimer(active, command.position, command.action)
            if (next === active) return readState(tx)
            activeStore.put(next, singletonKey)
            break
          }
          case 'finish':
            history.add(finishSession(active, command.now, command.outcome))
            activeStore.delete(singletonKey)
            break
          case 'discard':
            activeStore.delete(singletonKey)
            break
        }
      }
    }

    meta.put(revision + 1, revisionKey)
    return readState(tx)
  })
}
