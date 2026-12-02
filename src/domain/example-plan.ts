import { PLAN_TIME_ZONE } from './local-date'
import type { DayAssignment, PlanData } from './types'

export function createExamplePlan(): PlanData {
  const training: DayAssignment = { kind: 'template', templateId: 'example-workout' }

  return {
    exercises: [{
      id: 'example-exercise',
      name: 'ยกแขนด้านหน้า',
      kind: 'movement',
      instructions: 'ยกแขนไปด้านหน้าแล้วลดแขนลงช้า ๆ',
    }],
    templates: [{
      id: training.templateId,
      name: 'แผนออกกำลังกายตัวอย่าง',
      archived: false,
      phases: {
        warmup: [],
        main: [{
          id: 'example-set',
          exerciseId: 'example-exercise',
          sets: 1,
          target: { mode: 'reps', reps: 5 },
          restSeconds: 0,
        }],
        cooldown: [],
      },
    }],
    scheduleVersions: [{
      effectiveFrom: '2000-01-01',
      days: { mon: training, tue: training, wed: training, thu: training, fri: training, sat: training, sun: training },
    }],
    overrides: [],
    settings: { planTimeZone: PLAN_TIME_ZONE, keepScreenAwake: false, soundEnabled: false, vibrationEnabled: false },
  }
}
