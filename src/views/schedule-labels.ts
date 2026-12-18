import type { ScheduleResolution } from '../domain/schedule'
import type { DayAssignment, LocalDate, PlanData, Weekday } from '../domain/types'

export const weekdayNames: Record<Weekday, string> = {
  mon: 'วันจันทร์', tue: 'วันอังคาร', wed: 'วันพุธ', thu: 'วันพฤหัสบดี',
  fri: 'วันศุกร์', sat: 'วันเสาร์', sun: 'วันอาทิตย์',
}

const formatter = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeZone: 'UTC' })

export function formatPlanDate(date: LocalDate): string {
  return formatter.format(new Date(`${date}T00:00:00Z`))
}

export function resolutionLabel(resolution: ScheduleResolution): string {
  if (resolution.kind === 'template') return resolution.template.name + (resolution.defaults ? ' · ปรับรายการท่าแล้ว' : '')
  if (resolution.kind === 'rest') return 'วันพัก'
  if (resolution.kind === 'missing-template') return 'ไม่พบเทมเพลตที่กำหนดไว้'
  return 'ยังไม่มีแผน'
}

export function sourceLabel(resolution: ScheduleResolution): string {
  if (resolution.kind === 'unplanned') return ''
  return resolution.source === 'override' ? 'แผนเฉพาะวัน' : 'แผนประจำ'
}

export function assignmentLabel(assignment: DayAssignment | undefined, plan: PlanData): string {
  if (!assignment) return 'ยังไม่มีแผน'
  if (assignment.kind === 'rest') return 'วันพัก'
  return plan.templates.find(({ id }) => id === assignment.templateId)?.name ?? 'ไม่พบเทมเพลตที่กำหนดไว้'
}
