import type { LocalDate, Settings, Weekday } from './types'

export const PLAN_TIME_ZONE: Settings['planTimeZone'] = 'Asia/Bangkok'

const dateInPlanZone = new Intl.DateTimeFormat('en-CA', {
  timeZone: PLAN_TIME_ZONE,
  calendar: 'gregory',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const weekdays: readonly Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

export function isLocalDate(value: unknown): value is LocalDate {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) {
    return false
  }

  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function localDateAt(instant: Date): LocalDate {
  const parts = dateInPlanZone.formatToParts(instant)
  const year = parts.find(({ type }) => type === 'year')!.value.padStart(4, '0')
  const month = parts.find(({ type }) => type === 'month')!.value
  const day = parts.find(({ type }) => type === 'day')!.value
  return `${year}-${month}-${day}`
}

export function weekdayOf(date: LocalDate): Weekday {
  if (!isLocalDate(date)) {
    throw new RangeError(`Invalid LocalDate: ${date}`)
  }

  return weekdays[new Date(`${date}T00:00:00Z`).getUTCDay()]!
}

export function shiftLocalDate(date: LocalDate, days: number): LocalDate | undefined {
  if (!isLocalDate(date)) return
  const calendarDate = new Date(`${date}T00:00:00Z`)
  calendarDate.setUTCDate(calendarDate.getUTCDate() + days)
  if (!Number.isFinite(calendarDate.getTime())) return
  const shifted = calendarDate.toISOString().split('T')[0]
  return isLocalDate(shifted) ? shifted : undefined
}

export function datesInWeek(date: LocalDate): LocalDate[] {
  const weekday = weekdays.indexOf(weekdayOf(date))
  const offset = (weekday + 6) % 7
  return Array.from({ length: 7 }, (_, index) => shiftLocalDate(date, index - offset)).filter(isLocalDate)
}
