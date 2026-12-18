import { isLocalDate, PLAN_TIME_ZONE } from './local-date'
import { validateActualSet, type HistoryEntry, type SetResult } from './session'
import {
  phases, type DailyOverride, type DayAssignment, type ExerciseDefinition, type ExerciseKind,
  type ExercisePrescription, type HeartRateZone, type Phase, type PlanData, type Settings,
  type Target, type Weekday, type WeeklyScheduleVersion, type WorkoutTemplate,
} from './types'

const backupFormat = 'personal-workout-tracker'
const weekdays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const satisfies readonly Weekday[]
export const MAX_BACKUP_BYTES = 32 * 1024 * 1024

export interface WorkoutBackup {
  format: typeof backupFormat
  schemaVersion: 1 | 2
  exportedAt: string
  plan: PlanData
  history: HistoryEntry[]
}

export class BackupError extends Error {}

export function createBackup(plan: PlanData, history: HistoryEntry[], now: Date): WorkoutBackup {
  return { format: backupFormat, schemaVersion: plan.overrides.some(entry => entry.customization) ? 2 : 1, exportedAt: now.toISOString(), plan, history }
}

export function checkBackupSize(bytes: number) {
  if (bytes === 0) throw new BackupError('ไฟล์สำรองว่าง')
  if (bytes > MAX_BACKUP_BYTES) throw new BackupError('ไฟล์สำรองมีขนาดเกิน 32 MiB')
}

function check(condition: unknown, path: string, message: string): asserts condition {
  if (!condition) throw new BackupError(`${path} · ${message}`)
}

function object(value: unknown, path: string): Record<string, unknown> {
  check(value !== null && typeof value === 'object' && !Array.isArray(value), path, 'ต้องเป็นอ็อบเจ็กต์')
  return value as Record<string, unknown>
}

function list<T>(value: unknown, path: string, parse: (item: unknown, path: string) => T): T[] {
  check(Array.isArray(value), path, 'ต้องเป็นรายการ')
  return value.map((item, index) => parse(item, `${path}[${index}]`))
}

function string(value: unknown, path: string, nonempty = false): string {
  check(typeof value === 'string' && (!nonempty || value.trim().length > 0), path,
    nonempty ? 'ต้องเป็นข้อความที่ไม่ว่าง' : 'ต้องเป็นข้อความ')
  return value
}

function optionalString(value: unknown, path: string): string | undefined {
  return value === undefined ? undefined : string(value, path)
}

function boolean(value: unknown, path: string): boolean {
  check(typeof value === 'boolean', path, 'ต้องเป็น true หรือ false')
  return value
}

function integer(value: unknown, path: string, min = 1): number {
  check(typeof value === 'number' && Number.isSafeInteger(value) && value >= min, path, `ต้องเป็นจำนวนเต็มตั้งแต่ ${min}`)
  return value
}

function choice<T extends string>(value: unknown, options: readonly T[], path: string): T {
  check(typeof value === 'string' && (options as readonly string[]).includes(value), path, 'ค่าที่เลือกไม่รองรับ')
  return value as T
}

function localDate(value: unknown, path: string): string {
  check(isLocalDate(value), path, 'ต้องเป็นวันที่จริงในรูป YYYY-MM-DD')
  return value
}

function utcInstant(value: unknown, path: string): string {
  check(typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?Z$/.test(value) &&
    isLocalDate(value.slice(0, 10)), path, 'ต้องเป็นวันเวลา UTC ที่ถูกต้อง')
  return new Date(value).toISOString()
}

function mediaUrl(value: unknown, path: string): string | undefined {
  if (value === undefined) return
  const url = string(value, path, true)
  try {
    if (new URL(url).protocol === 'https:') return url
  } catch {
    // Invalid URL.
  }
  throw new BackupError(`${path} · ต้องเป็น URL แบบ HTTPS`)
}

function zone(value: unknown, path: string): HeartRateZone {
  const parsed = integer(value, path)
  check(parsed <= 5, path, 'ต้องเป็นโซน 1–5')
  return parsed as HeartRateZone
}

function parseTarget(value: unknown, path: string): Target {
  const target = object(value, path)
  const mode = choice(target.mode, ['reps', 'duration', 'both'], `${path}.mode`)
  if (mode === 'reps') return { mode, reps: integer(target.reps, `${path}.reps`) }
  const duration = target.durationSeconds === undefined ? {} : {
    durationSeconds: integer(target.durationSeconds, `${path}.durationSeconds`),
  }
  if (mode === 'duration') return { mode, ...duration }
  return { mode, reps: integer(target.reps, `${path}.reps`), ...duration }
}

function parsePrescriptionFields(value: Record<string, unknown>, path: string) {
  const fields: Omit<ExercisePrescription, 'id' | 'notes'> = {
    exerciseId: string(value.exerciseId, `${path}.exerciseId`, true),
    sets: integer(value.sets, `${path}.sets`),
    target: parseTarget(value.target, `${path}.target`),
    restSeconds: integer(value.restSeconds, `${path}.restSeconds`, 0),
  }
  if (value.restAfterExerciseSeconds !== undefined) {
    fields.restAfterExerciseSeconds = integer(value.restAfterExerciseSeconds, `${path}.restAfterExerciseSeconds`, 0)
  }
  if (value.preferredZones !== undefined) {
    const zonePath = `${path}.preferredZones`
    const zones = object(value.preferredZones, zonePath)
    const min = zone(zones.min, `${zonePath}.min`)
    const max = zone(zones.max, `${zonePath}.max`)
    check(min <= max, zonePath, 'โซนเริ่มต้นต้องไม่เกินโซนสุดท้าย')
    fields.preferredZones = { min, max }
  }
  return fields
}

function parsePhases<T>(value: unknown, path: string, parse: (item: unknown, path: string) => T): Record<Phase, T[]> {
  const obj = object(value, path)
  return {
    warmup: list(obj.warmup, `${path}.warmup`, parse),
    main: list(obj.main, `${path}.main`, parse),
    cooldown: list(obj.cooldown, `${path}.cooldown`, parse),
  }
}

function unique<T>(items: T[], key: (item: T) => string, path: string) {
  const seen = new Set<string>()
  for (const [index, item] of items.entries()) {
    const id = key(item)
    check(!seen.has(id), `${path}[${index}]`, 'มี ID หรือวันที่ซ้ำ')
    seen.add(id)
  }
}

function parseSettings(value: unknown, path: string): Settings {
  const settings = object(value, path)
  check(settings.planTimeZone === PLAN_TIME_ZONE, `${path}.planTimeZone`, 'เขตเวลาแผนไม่รองรับ')
  return {
    planTimeZone: PLAN_TIME_ZONE,
    keepScreenAwake: boolean(settings.keepScreenAwake, `${path}.keepScreenAwake`),
    soundEnabled: boolean(settings.soundEnabled, `${path}.soundEnabled`),
    vibrationEnabled: boolean(settings.vibrationEnabled, `${path}.vibrationEnabled`),
  }
}

function exerciseKind(value: unknown, path: string): ExerciseKind {
  return choice(value, ['movement', 'cardio'], path)
}

function parsePlan(value: unknown, version: 1 | 2): PlanData {
  const data = object(value, 'plan')
  const exercises = list<ExerciseDefinition>(data.exercises, 'plan.exercises', (value, path) => {
    const item = object(value, path)
    return {
      id: string(item.id, `${path}.id`, true),
      name: string(item.name, `${path}.name`, true),
      kind: exerciseKind(item.kind, `${path}.kind`),
      instructions: string(item.instructions, `${path}.instructions`),
      notes: optionalString(item.notes, `${path}.notes`),
      mediaUrl: mediaUrl(item.mediaUrl, `${path}.mediaUrl`),
    }
  })
  unique(exercises, ({ id }) => id, 'plan.exercises')
  const exerciseById = new Map(exercises.map((item) => [item.id, item]))
  function prescriptionGroups(value: unknown, path: string) {
    const groups = parsePhases(value, `${path}.phases`, (value, itemPath): ExercisePrescription => {
      const item = object(value, itemPath)
      const fields = parsePrescriptionFields(item, itemPath)
      const exercise = exerciseById.get(fields.exerciseId)
      check(exercise, `${itemPath}.exerciseId`, 'ไม่พบท่าที่อ้างถึง')
      check(!fields.preferredZones || exercise.kind === 'cardio', `${itemPath}.preferredZones`, 'โซนใช้กับท่าคาร์ดิโอเท่านั้น')
      return { ...fields, id: string(item.id, `${itemPath}.id`, true), notes: optionalString(item.notes, `${itemPath}.notes`) }
    })
    unique(phases.flatMap((phase) => groups[phase]), (item) => item.id, `${path}.phases`)
    return groups
  }
  const templates = list<WorkoutTemplate>(data.templates, 'plan.templates', (value, path) => {
    const template = object(value, path)
    const groups = prescriptionGroups(template.phases, path)
    return {
      id: string(template.id, `${path}.id`, true),
      name: string(template.name, `${path}.name`, true),
      archived: boolean(template.archived, `${path}.archived`),
      phases: groups,
    }
  })
  unique(templates, ({ id }) => id, 'plan.templates')
  const assignedIds = new Set(templates.filter((template) => phases.some((phase) => template.phases[phase].length > 0)).map(({ id }) => id))

  function assignment(value: unknown, path: string): DayAssignment {
    const item = object(value, path)
    const kind = choice(item.kind, ['rest', 'template'], `${path}.kind`)
    if (kind === 'rest') return { kind }
    const templateId = string(item.templateId, `${path}.templateId`, true)
    check(assignedIds.has(templateId), `${path}.templateId`, 'ไม่พบเทมเพลตที่อ้างถึงหรือเทมเพลตไม่มีท่า')
    return { kind, templateId }
  }

  const scheduleVersions = list<WeeklyScheduleVersion>(data.scheduleVersions, 'plan.scheduleVersions', (value, path) => {
    const version = object(value, path)
    const days = object(version.days, `${path}.days`)
    return {
      effectiveFrom: localDate(version.effectiveFrom, `${path}.effectiveFrom`),
      days: Object.fromEntries(weekdays.map((day) => [day, assignment(days[day], `${path}.days.${day}`)])) as Record<Weekday, DayAssignment>,
    }
  })
  unique(scheduleVersions, ({ effectiveFrom }) => effectiveFrom, 'plan.scheduleVersions')
  scheduleVersions.sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
  const overrides = list<DailyOverride>(data.overrides, 'plan.overrides', (value, path) => {
    const override = object(value, path)
    const entry: DailyOverride = { date: localDate(override.date, `${path}.date`), assignment: assignment(override.assignment, `${path}.assignment`) }
    if (override.customization !== undefined) {
      const field = `${path}.customization`
      check(version === 2 && entry.assignment.kind === 'template', field, 'รายการที่ปรับต้องอยู่ในแผนฝึกของไฟล์เวอร์ชัน 2')
      const custom = object(override.customization, field)
      const groups = prescriptionGroups(custom.phases, field)
      check(phases.some(phase => groups[phase].length), field, 'ต้องมีอย่างน้อยหนึ่งท่า')
      entry.customization = { phases: groups, origin: choice(custom.origin, ['weekly', 'override'], `${field}.origin`) }
    }
    return entry
  })
  unique(overrides, ({ date }) => date, 'plan.overrides')
  return { exercises, templates, scheduleVersions, overrides, settings: parseSettings(data.settings, 'plan.settings') }
}

function parseHistoryEntry(value: unknown, path: string): HistoryEntry {
  const entry = object(value, path)
  const snapshot = object(entry.snapshot, `${path}.snapshot`)
  const groups = parsePhases(snapshot.phases, `${path}.snapshot.phases`, (value, itemPath) => {
    const item = object(value, itemPath)
    const fields = parsePrescriptionFields(item, itemPath)
    const kind = exerciseKind(item.kind, `${itemPath}.kind`)
    check(!fields.preferredZones || kind === 'cardio', `${itemPath}.preferredZones`, 'โซนใช้กับท่าคาร์ดิโอเท่านั้น')
    return {
      ...fields,
      itemId: string(item.itemId, `${itemPath}.itemId`, true),
      name: string(item.name, `${itemPath}.name`, true),
      kind,
      instructions: string(item.instructions, `${itemPath}.instructions`),
      exerciseNotes: optionalString(item.exerciseNotes, `${itemPath}.exerciseNotes`),
      prescriptionNotes: optionalString(item.prescriptionNotes, `${itemPath}.prescriptionNotes`),
      mediaUrl: mediaUrl(item.mediaUrl, `${itemPath}.mediaUrl`),
    }
  })
  const items = phases.flatMap((phase) => groups[phase].map((item) => ({ ...item, phase })))
  check(items.length > 0, `${path}.snapshot.phases`, 'เซสชันต้องมีอย่างน้อยหนึ่งท่า')
  unique(items, ({ itemId }) => itemId, `${path}.snapshot.phases`)
  const outcome = choice(entry.outcome, ['completed', 'endedEarly'], `${path}.outcome`)

  let itemIndex = 0
  let expectedSet = 1
  let skipping = false
  const results = list<SetResult>(entry.results, `${path}.results`, (value, resultPath) => {
    const valueObject = object(value, resultPath)
    const phase = choice(valueObject.phase, phases, `${resultPath}.phase`)
    const itemId = string(valueObject.itemId, `${resultPath}.itemId`, true)
    const setNumber = integer(valueObject.setNumber, `${resultPath}.setNumber`)
    const status = choice(valueObject.status, ['done', 'skipped'], `${resultPath}.status`)
    const item = items[itemIndex]
    check(item && phase === item.phase && itemId === item.itemId && setNumber === expectedSet,
      resultPath, 'เซ็ตอ้างถึงตำแหน่งที่ไม่มีใน snapshot ซ้ำ หรือผิดลำดับ')
    check(!skipping || status === 'skipped', resultPath, 'เซ็ตข้ามแล้วต้องต่อเนื่องถึงจบท่า')

    const actualReps = valueObject.actualReps === undefined ? undefined : integer(valueObject.actualReps, `${resultPath}.actualReps`)
    const actualDurationSeconds = valueObject.actualDurationSeconds === undefined
      ? undefined : integer(valueObject.actualDurationSeconds, `${resultPath}.actualDurationSeconds`)
    const heartRateZone = valueObject.heartRateZone === undefined ? undefined : zone(valueObject.heartRateZone, `${resultPath}.heartRateZone`)
    if (status === 'done') {
      const message = validateActualSet(item, { actualReps, actualDurationSeconds, heartRateZone })
      check(!message, resultPath, message ?? '')
    } else {
      check(actualReps === undefined && actualDurationSeconds === undefined && heartRateZone === undefined,
        resultPath, 'เซ็ตที่ข้ามต้องไม่มีค่าจริง')
    }
    skipping = status === 'skipped' && expectedSet < item.sets
    if (expectedSet === item.sets) {
      itemIndex++
      expectedSet = 1
    } else {
      expectedSet++
    }
    if (status === 'skipped') return { phase, itemId, setNumber, status }
    return { phase, itemId, setNumber, status, actualReps, actualDurationSeconds, heartRateZone }
  })
  check(!skipping && (itemIndex === items.length) === (outcome === 'completed'),
    `${path}.results`, 'จำนวนเซ็ตไม่สอดคล้องกับผลการจบเซสชัน')

  return {
    id: string(entry.id, `${path}.id`, true),
    plannedDate: localDate(entry.plannedDate, `${path}.plannedDate`),
    startedAt: utcInstant(entry.startedAt, `${path}.startedAt`),
    finishedAt: utcInstant(entry.finishedAt, `${path}.finishedAt`),
    outcome,
    snapshot: {
      templateId: string(snapshot.templateId, `${path}.snapshot.templateId`, true),
      templateName: string(snapshot.templateName, `${path}.snapshot.templateName`, true),
      source: choice(snapshot.source, ['weekly', 'override'], `${path}.snapshot.source`),
      phases: groups,
    },
    results,
  }
}

export function parseBackup(text: string): WorkoutBackup {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new BackupError('อ่าน JSON ไม่ได้ กรุณาเลือกไฟล์สำรองที่ถูกต้อง')
  }
  const file = object(parsed, 'backup')
  check(file.format === backupFormat, 'format', 'ไฟล์นี้ไม่ใช่ backup ของ Personal Workout Tracker')
  check(file.schemaVersion === 1 || file.schemaVersion === 2, 'schemaVersion', 'รองรับไฟล์สำรองเวอร์ชัน 1 และ 2 เท่านั้น')
  const exportedAt = utcInstant(file.exportedAt, 'exportedAt')
  const plan = parsePlan(file.plan, file.schemaVersion)
  const history = list(file.history, 'history', parseHistoryEntry)
  unique(history, ({ id }) => id, 'history')
  return { format: backupFormat, schemaVersion: file.schemaVersion, exportedAt, plan, history }
}
