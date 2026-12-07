import type { ScheduleFields, ScheduleShift } from '../domain/schedule-shift'
import { computed, inject, provide, ref, shallowRef, type InjectionKey } from 'vue'
import { localDateAt } from '../domain/local-date'
import { emptyPlan, LibraryError } from '../domain/library'
import { BackupError, createBackup } from '../domain/backup'
import { ScheduleError } from '../domain/schedule'
import { SessionError } from '../domain/session'
import { useRestCountdown } from './rest-countdown'
import type { LocalDate } from '../domain/types'
import {
  openWorkoutDatabase, readActiveWorkout, readWorkoutState, writeWorkoutState,
  StaleWorkoutState, type WorkoutCommand, type WorkoutState,
} from '../storage/database'

function createWorkout() {
  const state = shallowRef<WorkoutState>()
  const loading = ref(true)
  const saving = ref(false)
  const error = ref('')
  let db: IDBDatabase | undefined
  const undoShift = shallowRef<{ revision: number; schedule: ScheduleFields }>()
  const canUndoShift = computed(() => undoShift.value?.revision !== undefined
    && undoShift.value.revision === state.value?.revision)

  async function load() {
    undoShift.value = undefined
    loading.value = true
    error.value = ''
    try {
      db?.close()
      db = await openWorkoutDatabase()
      let latest = await readWorkoutState(db)
      if (import.meta.env.DEV && !latest.plan) {
        const plan = import.meta.env.MODE === 'seed'
          ? (await import('../domain/starter-plan')).createStarterPlan(localDateAt(new Date()))
          : (await import('../domain/example-plan')).createExamplePlan()
        try {
          latest = await writeWorkoutState(db, latest.revision, { kind: 'seed', plan })
        } catch (cause) {
          if (!(cause instanceof StaleWorkoutState)) throw cause
          latest = await readWorkoutState(db)
        }
      }
      state.value = latest
    } catch {
      state.value = undefined
      error.value = 'เปิดข้อมูลไม่ได้ กรุณาลองใหม่ หากมีแท็บอื่นของแอปเปิดอยู่ ให้ปิดแท็บนั้นก่อน'
    } finally {
      loading.value = false
    }
  }

  async function save(command: WorkoutCommand, expectedRevision = state.value?.revision): Promise<boolean> {
    if (!db || expectedRevision === undefined || saving.value) return false
    saving.value = true
    error.value = ''
    try {
      state.value = await writeWorkoutState(db, expectedRevision, command)
      undoShift.value = undefined
      return true
    } catch (cause) {
      if (cause instanceof StaleWorkoutState) {
        try {
          state.value = await readWorkoutState(db)
          error.value = 'ข้อมูลเปลี่ยนในอีกแท็บ ตรวจข้อมูลล่าสุดแล้วกดอีกครั้ง'
        } catch {
          error.value = 'โหลดข้อมูลล่าสุดไม่สำเร็จ กรุณาลองบันทึกอีกครั้ง'
        }
      } else {
        error.value = cause instanceof LibraryError || cause instanceof ScheduleError || cause instanceof SessionError || cause instanceof BackupError
          ? cause.message : 'บันทึกไม่สำเร็จ กรุณาลองใหม่'
      }
      return false
    } finally {
      saving.value = false
    }
  }

  async function shiftSchedule(action: ScheduleShift, revision: number) {
    const plan = state.value?.plan
    if (!plan || state.value?.revision !== revision) return false
    const { overrides, scheduleVersions } = plan
    if (!await save({ kind: 'shift-schedule', action }, revision)) return false
    undoShift.value = { revision: revision + 1, schedule: { overrides, scheduleVersions } }
    return true
  }

  async function undoScheduleShift() {
    const undo = undoShift.value
    if (!undo || !canUndoShift.value) return false
    return save({ kind: 'undo-schedule-shift', schedule: undo.schedule }, undo.revision)
  }

  async function start(date: LocalDate) {
    const now = new Date()
    if (localDateAt(now) !== date) {
      error.value = 'วันที่เปลี่ยนแล้ว ตรวจแผนวันนี้แล้วกดเริ่มอีกครั้ง'
      return false
    }
    return save({ kind: 'start', id: crypto.randomUUID(), now })
  }

  async function discard() {
    const active = state.value?.active
    if (!active || !window.confirm('ยกเลิกเซสชันและล้างความคืบหน้าที่บันทึกไว้หรือไม่')) return false
    return save({ kind: 'discard', id: active.id })
  }

  async function exportBackup() {
    if (!db) throw new BackupError('ยังเปิดข้อมูลสำหรับส่งออกไม่ได้')
    const snapshot = await readWorkoutState(db)
    return createBackup(snapshot.plan ?? emptyPlan(), snapshot.history, new Date())
  }

  async function hasActiveWorkout() {
    if (!db) throw new Error('ยังเปิดข้อมูลเซสชันไม่ได้')
    return readActiveWorkout(db)
  }

  const countdown = useRestCountdown(state, saving, save)
  return { state, loading, saving, error, load, save, shiftSchedule, undoScheduleShift, canUndoShift, start, discard, exportBackup, hasActiveWorkout, ...countdown }
}

const workoutKey: InjectionKey<ReturnType<typeof createWorkout>> = Symbol('workout')

export function provideWorkout() {
  const workout = createWorkout()
  provide(workoutKey, workout)
  return workout
}

export function useWorkout() {
  const workout = inject(workoutKey)
  if (!workout) throw new Error('Workout state is unavailable')
  return workout
}
