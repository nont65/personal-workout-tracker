import { validatePrescriptions } from './library'
import { resolveSchedule, ScheduleError } from './schedule'
import { phases, type ExercisePrescription, type LocalDate, type Phase, type PlanData, type WorkoutTemplate } from './types'

type Groups = WorkoutTemplate['phases']
export const emptyWorkout = 'แผนออกกำลังกายต้องมีอย่างน้อยหนึ่งรายการ หากวันนี้ต้องการพัก ให้เปลี่ยนแผนเป็นวันพัก'
export const activeRestriction = 'ไม่สามารถปรับแผนได้ขณะที่มีการออกกำลังกายค้างอยู่'

export function moveEntry(items: ExercisePrescription[], id: string, direction: -1 | 1) {
  const index = items.findIndex(item => item.id === id)
  const destination = index + direction
  if (index < 0 || !items[destination]) return
  const entry = items[index]
  if (!entry) return
  items.splice(index, 1)
  items.splice(destination, 0, entry)
}

export function applyEntry(groups: Groups, phase: Phase, item: ExercisePrescription, from?: Phase) {
  if (from) {
    const index = groups[from].findIndex(entry => entry.id === item.id)
    const previous = groups[from][index]
    if (!previous || previous.exerciseId !== item.exerciseId || previous.target.mode !== item.target.mode) {
      throw new ScheduleError('ไม่สามารถเปลี่ยนท่าหรือวิธีวัดผลผ่านการแก้ไขได้')
    }
    if (phase === from) {
      groups[from][index] = item
      return
    }
    groups[from].splice(index, 1)
  }
  groups[phase].push(item)
}

// Compare training content in order, independent of generated IDs and property order.
function content(groups: Groups) {
  return JSON.stringify(phases.map(phase => groups[phase].map(item => [
    item.exerciseId, item.sets, item.target.mode,
    item.target.mode !== 'duration' && item.target.reps,
    item.target.mode !== 'reps' && item.target.durationSeconds,
    item.restSeconds, item.restAfterExerciseSeconds ?? 0, item.notes ?? '',
    item.preferredZones?.min, item.preferredZones?.max,
  ])))
}

export function saveDailyWorkout(plan: PlanData, date: LocalDate, templateId: string, groups: Groups): PlanData {
  const current = resolveSchedule(date, plan)
  if (current.kind !== 'template' || current.template.id !== templateId) throw new ScheduleError('แผนวันนี้เปลี่ยนแล้ว')
  const defaults = current.defaults ?? current.template
  const items = phases.flatMap(phase => groups[phase])
  if (!items.length) throw new ScheduleError(emptyWorkout)
  // Old backups can contain timed entries without a target. Never invent a target on reorder or reset.
  const untimed = new Set([current.template, defaults].flatMap(template => phases.flatMap(phase =>
    template.phases[phase].filter(item => item.target.mode !== 'reps' && item.target.durationSeconds === undefined)
      .map(item => item.id))))
  validatePrescriptions(items, plan, untimed)
  const previous = plan.overrides.find(entry => entry.date === date)
  const origin = previous?.customization?.origin ?? current.source
  const overrides = plan.overrides.filter(entry => entry.date !== date)
  const assignment = { kind: 'template', templateId } as const
  if (content(groups) === content(defaults.phases)) {
    const weekly = resolveSchedule(date, { ...plan, overrides })
    if (origin === 'override' || weekly.kind !== 'template' || weekly.template.id !== templateId) {
      overrides.push({ date, assignment })
    }
  } else {
    overrides.push({ date, assignment, customization: { origin, phases: groups } })
  }
  return { ...plan, overrides }
}
