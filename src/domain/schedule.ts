import { isLocalDate, weekdayOf } from './local-date'
import { phases, type DayAssignment, type Id, type LocalDate, type PlanData, type WeeklyScheduleVersion, type WorkoutTemplate } from './types'

type AssignmentSource = 'weekly' | 'override'

export type ScheduleResolution =
  | { kind: 'unplanned' }
  | { kind: 'rest'; source: AssignmentSource }
  | { kind: 'template'; source: AssignmentSource; template: WorkoutTemplate; defaults?: WorkoutTemplate }
  | { kind: 'missing-template'; source: AssignmentSource; templateId: Id }

type ScheduleData = Pick<PlanData, 'scheduleVersions' | 'overrides' | 'templates'>

export function weeklyVersionAt(date: LocalDate, versions: WeeklyScheduleVersion[]) {
  let result: WeeklyScheduleVersion | undefined
  for (const version of versions) {
    if (version.effectiveFrom <= date && (!result || version.effectiveFrom > result.effectiveFrom)) {
      result = version
    }
  }
  return result
}

export function resolveSchedule(date: LocalDate, plan: ScheduleData): ScheduleResolution {
  const weekday = weekdayOf(date)
  const override = plan.overrides.find((entry) => entry.date === date)
  const assignment = override?.assignment ?? weeklyVersionAt(date, plan.scheduleVersions)?.days[weekday]
  if (!assignment) return { kind: 'unplanned' }

  const source = override ? 'override' : 'weekly'
  if (assignment.kind === 'rest') return { kind: 'rest', source }

  const { templateId } = assignment
  const template = plan.templates.find((entry) => entry.id === templateId)
  if (template && override?.customization) {
    return { kind: 'template', source, defaults: template, template: { ...template, phases: override.customization.phases } }
  }
  return template ? { kind: 'template', source, template } : { kind: 'missing-template', source, templateId }
}

export type ScheduleChange =
  | { kind: 'daily'; date: LocalDate; assignment: DayAssignment }
  | { kind: 'clear'; date: LocalDate }
  | { kind: 'permanent'; date: LocalDate; effectiveFrom: LocalDate; assignment: DayAssignment }

export class ScheduleError extends Error {}

export function canScheduleTemplate(template: WorkoutTemplate): boolean {
  return !template.archived && phases.some((phase) => template.phases[phase].length > 0)
}

export function applyScheduleChange(plan: PlanData, change: ScheduleChange): PlanData {
  if (!isLocalDate(change.date)) throw new ScheduleError('กรุณาเลือกวันที่ที่มีอยู่จริง')

  if (change.kind !== 'clear' && change.assignment.kind === 'template') {
    const { templateId } = change.assignment
    const template = plan.templates.find(({ id }) => id === templateId)
    if (!template || !canScheduleTemplate(template)) {
      throw new ScheduleError('เทมเพลตนี้ไม่พร้อมใช้จัดตาราง กรุณาเลือกเทมเพลตอื่น')
    }
  }

  if (change.kind !== 'permanent') {
    const previous = plan.overrides.find(entry => entry.date === change.date)
    if (change.kind === 'daily' && previous?.customization && previous.assignment.kind === 'template'
      && change.assignment.kind === 'template' && previous.assignment.templateId === change.assignment.templateId) return plan
    const overrides = plan.overrides.filter(({ date }) => date !== change.date)
    if (change.kind === 'daily') overrides.push({ date: change.date, assignment: change.assignment })
    return { ...plan, overrides }
  }

  const { effectiveFrom, assignment } = change
  if (!isLocalDate(effectiveFrom)) throw new ScheduleError('กรุณาเลือกวันเริ่มมีผลที่มีอยู่จริง')

  const weekday = weekdayOf(change.date)
  const rest: DayAssignment = { kind: 'rest' }
  const baseDays = weeklyVersionAt(effectiveFrom, plan.scheduleVersions)?.days ?? {
    mon: rest, tue: rest, wed: rest, thu: rest, fri: rest, sat: rest, sun: rest,
  }
  const scheduleVersions = plan.scheduleVersions.filter((version) => version.effectiveFrom !== effectiveFrom)
    .map((version) => version.effectiveFrom > effectiveFrom
      ? { ...version, days: { ...version.days, [weekday]: assignment } }
      : version)
  scheduleVersions.push({ effectiveFrom, days: { ...baseDays, [weekday]: assignment } })
  scheduleVersions.sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
  return { ...plan, scheduleVersions }
}

export function affectsToday(plan: PlanData, change: ScheduleChange, today: LocalDate) {
  if (change.date === today) return true
  if (change.kind !== 'permanent') return false
  if (change.effectiveFrom > today || plan.overrides.some(entry => entry.date === today)) return false
  return weekdayOf(change.date) === weekdayOf(today) || !weeklyVersionAt(today, plan.scheduleVersions)
}
