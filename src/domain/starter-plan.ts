import { emptyPlan } from './library'
import type { DayAssignment, ExercisePrescription, LocalDate, Phase, PlanData, WorkoutTemplate } from './types'

type StarterExercise = Pick<ExercisePrescription, 'exerciseId' | 'target' | 'preferredZones'>

function starterTemplate(
  id: string,
  name: string,
  main: StarterExercise,
  cooldown: StarterExercise = { exerciseId: 'slow-walk', target: { mode: 'duration', durationSeconds: 60 } },
): WorkoutTemplate {
  function prescription(phase: Phase, exercise: StarterExercise): ExercisePrescription {
    return { ...exercise, id: `${id}-${phase}`, sets: 1, restSeconds: 0 }
  }

  return {
    id, name, archived: false,
    phases: {
      warmup: [prescription('warmup', { exerciseId: 'shoulder-circles', target: { mode: 'both', reps: 10, durationSeconds: 30 } })],
      main: [prescription('main', main)],
      cooldown: [prescription('cooldown', cooldown)],
    },
  }
}

export function createStarterPlan(effectiveFrom: LocalDate): PlanData {
  const strengthA = starterTemplate('strength-a', 'Strength A', {
    exerciseId: 'shallow-squat', target: { mode: 'reps', reps: 5 },
  })
  const strengthB = starterTemplate('strength-b', 'Strength B', {
    exerciseId: 'glute-bridge', target: { mode: 'reps', reps: 5 },
  })
  const strengthC = starterTemplate('strength-c', 'Strength C', {
    exerciseId: 'heel-raise', target: { mode: 'reps', reps: 5 },
  })
  const elliptical = starterTemplate('elliptical', 'Elliptical', {
    exerciseId: 'elliptical-machine', target: { mode: 'duration', durationSeconds: 120 },
    preferredZones: { min: 1, max: 2 },
  })
  const recovery = starterTemplate('active-recovery', 'Active Recovery', {
    exerciseId: 'walk-in-place', target: { mode: 'duration', durationSeconds: 60 },
  }, {
    exerciseId: 'slow-breathing', target: { mode: 'both', reps: 5, durationSeconds: 30 },
  })

  const assign = (template: WorkoutTemplate): DayAssignment => ({ kind: 'template', templateId: template.id })

  return {
    ...emptyPlan(),
    exercises: [
      {
        id: 'shoulder-circles', name: 'หมุนไหล่', kind: 'movement',
        instructions: 'ผ่อนแขนข้างลำตัวแล้วหมุนไหล่ไปด้านหน้าและด้านหลังทิศละ 5 ครั้ง',
      },
      {
        id: 'shallow-squat', name: 'ย่อเข่าตื้นแบบยืน', kind: 'movement',
        instructions: 'ยืนแล้วย่อเข่าเล็กน้อย จากนั้นกลับมายืนตรง',
      },
      {
        id: 'glute-bridge', name: 'ยกสะโพกจากพื้น', kind: 'movement',
        instructions: 'นอนหงาย ชันเข่า ยกสะโพกขึ้นแล้วลดลง',
      },
      {
        id: 'heel-raise', name: 'ยกส้นเท้าสองข้าง', kind: 'movement',
        instructions: 'ยืนแล้วยกส้นเท้าพร้อมกัน จากนั้นลดส้นเท้าลง',
      },
      {
        id: 'elliptical-machine', name: 'Elliptical', kind: 'cardio',
        instructions: 'เคลื่อนคันเหยียบให้ต่อเนื่อง บันทึกเวลาและโซนจริงเมื่อจบ',
      },
      {
        id: 'walk-in-place', name: 'เดินอยู่กับที่', kind: 'movement',
        instructions: 'ยกเท้าสลับกันโดยอยู่ที่เดิม',
      },
      {
        id: 'slow-walk', name: 'เดินช้าลง', kind: 'movement',
        instructions: 'ลดความเร็วในการเดินลงตามสบาย',
      },
      {
        id: 'slow-breathing', name: 'หายใจช้า ๆ', kind: 'movement',
        instructions: 'ยืนผ่อนแขน หายใจเข้าและออกช้า ๆ',
      },
    ],
    templates: [strengthA, strengthB, strengthC, elliptical, recovery],
    scheduleVersions: [{
      effectiveFrom,
      days: {
        mon: assign(strengthA), tue: assign(elliptical), wed: assign(strengthB), thu: assign(recovery),
        fri: assign(strengthC), sat: { kind: 'rest' }, sun: { kind: 'rest' },
      },
    }],
  }
}
