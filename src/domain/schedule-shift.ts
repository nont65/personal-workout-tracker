import { isLocalDate, shiftLocalDate, weekdayOf } from './local-date'
import { resolveSchedule, ScheduleError, weeklyVersionAt } from './schedule'
import { supportsSession } from './session'
import type { DailyOverride, LocalDate, PlanData, WeeklyScheduleVersion } from './types'

export type ScheduleFields = Pick<PlanData, 'overrides' | 'scheduleVersions'>

export interface ScheduleShift {
  source: LocalDate
  today: LocalDate
  mode: 'ongoing' | 'next-rest'
}

function nextDay(date: LocalDate): LocalDate {
  const next = shiftLocalDate(date, 1)
  if (!next) throw new ScheduleError('วันที่หลังเลื่อนอยู่นอกช่วงปฏิทิน')
  return next
}

export function canShiftWorkout(date: LocalDate, plan: PlanData) {
  const workout = resolveSchedule(date, plan)
  return workout.kind === 'template' && supportsSession(workout.template, plan.exercises)
}

function rotate(version: WeeklyScheduleVersion, effectiveFrom: LocalDate): WeeklyScheduleVersion {
  const { sun, mon, tue, wed, thu, fri, sat } = version.days
  return { effectiveFrom, days: { mon: sun, tue: mon, wed: tue, thu: wed, fri: thu, sat: fri, sun: sat } }
}

function shiftToRest(plan: PlanData, source: LocalDate, first: DailyOverride) {
  // Read the old queue before replacing any of its assignments.
  const overrides = new Map(plan.overrides.map(entry => [entry.date, entry]))
  const versions = [...plan.scheduleVersions].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
  const restOverrides = plan.overrides.filter(entry => entry.assignment.kind === 'rest' && entry.date > source)
    .map(entry => entry.date).sort()
  let end = nextDay(source)
  while (true) {
    const version = weeklyVersionAt(end, versions)
    const assignment = overrides.get(end)?.assignment ?? version?.days[weekdayOf(end)]
    if (assignment?.kind === 'rest') break
    if (!assignment) throw new ScheduleError('มีวันที่ยังไม่ได้จัดแผนในช่วงที่จะเลื่อน')

    if (version && Object.values(version.days).every(day => day.kind !== 'rest')) {
      // A stretch of weekly workouts cannot contain a rest before one of these dates.
      const nextVersion = versions.find(entry => entry.effectiveFrom > end)?.effectiveFrom
      const nextRest = restOverrides.find(date => date > end)
      const next = [nextVersion, nextRest].filter(date => date !== undefined).sort()[0]
      if (!next) throw new ScheduleError('ไม่พบวันพักถัดไปในตาราง')
      end = next
    } else {
      const next = shiftLocalDate(end, 1)
      if (!next) throw new ScheduleError('ไม่พบวันพักถัดไปในตาราง')
      end = next
    }
  }

  const shifted = plan.overrides.filter(({ date }) => date < source || date > end)
  shifted.push(first)
  for (let date = source; date < end; date = nextDay(date)) {
    const original = overrides.get(date)
    const assignment = original?.assignment ?? weeklyVersionAt(date, versions)?.days[weekdayOf(date)]
    if (!assignment) throw new ScheduleError('มีวันที่ยังไม่ได้จัดแผนในช่วงที่จะเลื่อน')
    shifted.push({ ...original, date: nextDay(date), assignment })
  }
  return { end, overrides: shifted, scheduleVersions: plan.scheduleVersions }
}

export function previewScheduleShift(plan: PlanData, shift: ScheduleShift, occupied: readonly LocalDate[]) {
  const { source, today, mode } = shift
  const yesterday = shiftLocalDate(today, -1)
  if (!isLocalDate(source) || (source !== yesterday && source < today)) {
    throw new ScheduleError('กรุณาเลือกแผนเมื่อวาน วันนี้ หรือวันล่วงหน้า')
  }
  if (!canShiftWorkout(source, plan)) throw new ScheduleError('วันที่เลือกไม่มีแผนฝึกที่พร้อมเลื่อน')
  const target = nextDay(source)
  const first: DailyOverride = { date: source, assignment: { kind: 'rest' } }
  const base = weeklyVersionAt(source, plan.scheduleVersions)
  const changes = mode === 'next-rest' ? shiftToRest(plan, source, first) : {
    end: undefined,
    overrides: [
      ...plan.overrides.map(entry => entry.date < source ? entry : { ...entry, date: nextDay(entry.date) }),
      first,
    ],
    scheduleVersions: [
      ...plan.scheduleVersions.filter(version => version.effectiveFrom <= source),
      ...(base ? [rotate(base, target)] : []),
      ...plan.scheduleVersions.filter(version => version.effectiveFrom > source)
        .map(version => rotate(version, nextDay(version.effectiveFrom))),
    ].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom)),
  }
  const { end, overrides, scheduleVersions } = changes
  const includes = (date: LocalDate) => date >= source && (!end || date <= end)
  return {
    end,
    schedule: { overrides, scheduleVersions } satisfies ScheduleFields,
    conflicts: [...new Set(occupied.filter(includes))].sort(),
    movedOverrides: plan.overrides.filter(entry => includes(entry.date))
      .map(entry => ({ ...entry, target: entry.date === end ? undefined : nextDay(entry.date) }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  }
}

export function occupiedScheduleDates(state: {
  active?: { plannedDate: LocalDate }
  history: readonly { plannedDate: LocalDate }[]
}) {
  return [
    ...state.history.map(entry => entry.plannedDate),
    ...(state.active ? [state.active.plannedDate] : []),
  ]
}
