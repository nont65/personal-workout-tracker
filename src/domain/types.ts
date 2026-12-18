export type Id = string
export type LocalDate = string
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'
export type Phase = 'warmup' | 'main' | 'cooldown'
export const phases = ['warmup', 'main', 'cooldown'] as const satisfies readonly Phase[]
export type HeartRateZone = 1 | 2 | 3 | 4 | 5
export type ExerciseKind = 'movement' | 'cardio'

export type Target =
  | { mode: 'reps'; reps: number }
  | { mode: 'duration'; durationSeconds?: number }
  | { mode: 'both'; reps: number; durationSeconds?: number }

export function singleTarget(target: Target): Exclude<Target, { mode: 'both' }> {
  return target.mode === 'both' ? { mode: 'duration', durationSeconds: target.durationSeconds } : target
}

export interface ExerciseDefinition {
  id: Id
  name: string
  kind: ExerciseKind
  instructions: string
  notes?: string
  mediaUrl?: string
}

export interface ExercisePrescription {
  id: Id
  exerciseId: Id
  sets: number
  target: Target
  restSeconds: number
  restAfterExerciseSeconds?: number
  notes?: string
  preferredZones?: { min: HeartRateZone; max: HeartRateZone }
}

export interface WorkoutTemplate {
  id: Id
  name: string
  archived: boolean
  phases: Record<Phase, ExercisePrescription[]>
}

export type DayAssignment = { kind: 'rest' } | { kind: 'template'; templateId: Id }

export interface WeeklyScheduleVersion {
  effectiveFrom: LocalDate
  days: Record<Weekday, DayAssignment>
}

export interface DailyOverride {
  date: LocalDate
  assignment: DayAssignment
  customization?: {
    phases: WorkoutTemplate['phases']
    origin: 'weekly' | 'override'
  }
}

export interface Settings {
  planTimeZone: 'Asia/Bangkok'
  keepScreenAwake: boolean
  soundEnabled: boolean
  vibrationEnabled: boolean
}

export interface PlanData {
  exercises: ExerciseDefinition[]
  templates: WorkoutTemplate[]
  scheduleVersions: WeeklyScheduleVersion[]
  overrides: DailyOverride[]
  settings: Settings
}
