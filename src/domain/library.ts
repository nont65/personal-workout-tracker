import { PLAN_TIME_ZONE } from './local-date'
import { applyScheduleChange, resolveSchedule } from './schedule'
import { phases, type ExerciseDefinition, type ExercisePrescription, type Id, type LocalDate, type Phase, type PlanData, type WorkoutTemplate } from './types'

export type LibraryCommand =
  | { kind: 'save-exercise'; mode: 'create' | 'edit'; exercise: ExerciseDefinition }
  | { kind: 'save-template'; mode: 'create' | 'edit'; template: WorkoutTemplate }
  | { kind: 'copy-template' | 'remove-template' | 'remove-exercise'; id: Id }

export class LibraryError extends Error {}

function requireValue(condition: unknown, message: string): asserts condition {
  if (!condition) throw new LibraryError(message)
}

export function emptyPlan(): PlanData {
  return {
    exercises: [], templates: [], scheduleVersions: [], overrides: [],
    settings: { planTimeZone: PLAN_TIME_ZONE, keepScreenAwake: false, soundEnabled: false, vibrationEnabled: false },
  }
}

export function templatesUsingExercise(plan: PlanData | undefined, id: Id) {
  return plan?.templates.filter((template) => phases.some((phase) =>
    template.phases[phase].some((item) => item.exerciseId === id),
  )) ?? []
}

export function dailyUsages(plan: PlanData | undefined, id: Id, zonesOnly = false) {
  return plan?.overrides.filter(({ customization }) => customization && phases.some(phase =>
    customization.phases[phase].some(item => item.exerciseId === id && (!zonesOnly || item.preferredZones)),
  )) ?? []
}

export function templateIsScheduled(plan: PlanData | undefined, id: Id): boolean {
  return !!plan && (
    plan.overrides.some(({ assignment }) => assignment.kind === 'template' && assignment.templateId === id) ||
    plan.scheduleVersions.some(({ days }) => Object.values(days).some(
      (assignment) => assignment.kind === 'template' && assignment.templateId === id,
    ))
  )
}

const positive = (value: number) => Number.isSafeInteger(value) && value > 0
const zone = (value: number) => positive(value) && value <= 5

function normalizeExercise(exercise: ExerciseDefinition, plan: PlanData): ExerciseDefinition {
  const name = exercise.name.trim()
  const mediaUrl = exercise.mediaUrl?.trim() || undefined
  requireValue(name, 'กรุณากรอกชื่อท่า')
  requireValue(exercise.kind === 'cardio' || exercise.kind === 'movement', 'ประเภทท่าไม่ถูกต้อง')
  if (mediaUrl) {
    try {
      if (new URL(mediaUrl).protocol !== 'https:') throw new TypeError()
    } catch {
      throw new LibraryError('ลิงก์สื่อต้องเป็น URL แบบ HTTPS')
    }
  }
  if (exercise.kind === 'movement') {
    requireValue(!dailyUsages(plan, exercise.id, true).length, 'มีแผนเฉพาะวันใช้โซนของท่านี้อยู่ จึงเปลี่ยนประเภทไม่ได้')
    const affected = templatesUsingExercise(plan, exercise.id).filter((template) => phases.some((phase) =>
      template.phases[phase].some((item) => item.exerciseId === exercise.id && item.preferredZones),
    ))
    requireValue(!affected.length, 'นำโซนออกจากเทมเพลตเหล่านี้ก่อนเปลี่ยนประเภทท่า: ' + affected.map(({ name }) => name).join(', '))
  }
  return { ...exercise, name, mediaUrl }
}

function normalizeTemplate(template: WorkoutTemplate, plan: PlanData): WorkoutTemplate {
  const name = template.name.trim()
  requireValue(name, 'กรุณากรอกชื่อเทมเพลต')
  const items = phases.flatMap((phase) => template.phases[phase])
  requireValue(items.length || !templateIsScheduled(plan, template.id), 'เทมเพลตที่ยังอยู่ในตารางต้องมีอย่างน้อยหนึ่งท่า')
  validatePrescriptions(items, plan)
  return { ...template, name }
}

export function validatePrescriptions(items: ExercisePrescription[], plan: PlanData, legacyUntimed = new Set<Id>()) {
  const ids = new Set<string>()
  for (const item of items) {
    requireValue(item.id.trim() && !ids.has(item.id), 'รายการท่าในเทมเพลตมี ID ซ้ำหรือว่าง')
    ids.add(item.id)
    const exercise = plan.exercises.find(({ id }) => id === item.exerciseId)
    requireValue(exercise, 'ไม่พบหนึ่งในท่าที่เลือก กรุณาตรวจคลังท่า')
    requireValue(positive(item.sets), 'จำนวนเซ็ตต้องเป็นจำนวนเต็มบวก')
    requireValue(item.restSeconds === 0 || positive(item.restSeconds), 'เวลาพักระหว่างเซ็ตต้องเป็นจำนวนเต็มตั้งแต่ 0 วินาที')
    const restAfterExercise = item.restAfterExerciseSeconds ?? 0
    requireValue(restAfterExercise === 0 || positive(restAfterExercise), 'เวลาพักก่อนท่าถัดไปต้องเป็นจำนวนเต็มตั้งแต่ 0 วินาที')
    const { target, preferredZones } = item
    requireValue(
      (target.mode === 'duration' || positive(target.reps)) &&
      (target.mode === 'reps' || (target.durationSeconds === undefined ? legacyUntimed.has(item.id) : positive(target.durationSeconds))),
      'จำนวนครั้งและเวลาตามเป้าหมายต้องเป็นจำนวนเต็มบวก',
    )
    if (preferredZones) {
      const { min, max } = preferredZones
      requireValue(exercise.kind === 'cardio' && zone(min) && zone(max) && min <= max,
        'เลือกช่วงโซน 1–5 สำหรับท่าคาร์ดิโอ โดยโซนเริ่มต้นต้องไม่เกินโซนสุดท้าย')
    }
  }
}

function saveItem<T extends { id: Id }>(items: T[], item: T, mode: 'create' | 'edit'): T[] {
  requireValue(item.id.trim(), 'ID ของรายการว่าง')
  const exists = items.some(({ id }) => id === item.id)
  requireValue(mode === 'edit' ? exists : !exists, 'รายการเปลี่ยนไปแล้ว กรุณาตรวจข้อมูลล่าสุด')
  return mode === 'create' ? [...items, item] : items.map((old) => old.id === item.id ? item : old)
}

export function changeLibrary(plan: PlanData, command: LibraryCommand, newId: () => Id): PlanData {
  switch (command.kind) {
    case 'save-exercise': {
      const exercise = normalizeExercise(command.exercise, plan)
      return { ...plan, exercises: saveItem(plan.exercises, exercise, command.mode) }
    }
    case 'save-template': {
      const archived = plan.templates.find(({ id }) => id === command.template.id)?.archived ?? false
      const template = normalizeTemplate({ ...command.template, archived }, plan)
      return { ...plan, templates: saveItem(plan.templates, template, command.mode) }
    }
    case 'remove-exercise':
      requireValue(!dailyUsages(plan, command.id).length, 'ลบท่านี้ไม่ได้เพราะยังมีแผนเฉพาะวันใช้อยู่')
      requireValue(!templatesUsingExercise(plan, command.id).length, 'ลบท่านี้ไม่ได้เพราะยังมีเทมเพลตใช้อยู่')
      return { ...plan, exercises: plan.exercises.filter(({ id }) => id !== command.id) }
    case 'remove-template':
      return { ...plan, templates: templateIsScheduled(plan, command.id)
        ? plan.templates.map((template) => template.id === command.id ? { ...template, archived: true } : template)
        : plan.templates.filter(({ id }) => id !== command.id) }
    case 'copy-template': {
      const source = plan.templates.find(({ id }) => id === command.id)
      requireValue(source, 'ไม่พบเทมเพลตที่จะทำสำเนา')
      const template = structuredClone(source)
      template.id = newId()
      template.name += ' (สำเนา)'
      template.archived = false
      for (const phase of phases) {
        for (const item of template.phases[phase]) item.id = newId()
      }
      return { ...plan, templates: saveItem(plan.templates, normalizeTemplate(template, plan), 'create') }
    }
  }
}

export function addExerciseForDay(
  plan: PlanData, date: LocalDate, phase: Phase, exercise: Omit<ExercisePrescription, 'id'>, newId: () => Id,
): PlanData {
  requireValue(phases.includes(phase), 'กรุณาเลือกช่วงออกกำลังกาย')
  const current = resolveSchedule(date, plan)
  requireValue(current.kind !== 'missing-template', 'กรุณาแก้เทมเพลตของวันนี้ก่อนเพิ่มท่า')
  const base = current.kind === 'template' ? current.template : undefined
  const suffix = ` · ${date}`
  const name = base ? (base.name.endsWith(suffix) ? base.name : base.name + suffix) : 'แผนเสริม' + suffix
  const draft: WorkoutTemplate = { id: newId(), name, archived: false, phases: { warmup: [], main: [], cooldown: [] } }
  draft.phases[phase].push({ ...exercise, id: newId() })
  const template = normalizeTemplate(draft, plan)
  if (base) {
    // Preserve prescriptions admitted by earlier backup formats.
    for (const phase of phases) {
      template.phases[phase].unshift(...base.phases[phase].map(item => ({ ...item, id: newId() })))
    }
  }
  const updated = { ...plan, templates: saveItem(plan.templates, template, 'create') }
  return applyScheduleChange(updated, { kind: 'daily', date, assignment: { kind: 'template', templateId: template.id } })
}
