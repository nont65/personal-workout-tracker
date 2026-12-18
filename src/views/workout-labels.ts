import { formatDuration } from '../domain/duration-format'
import type { ExercisePrescription, Phase } from '../domain/types'

export const phaseNames: Record<Phase, string> = {
  warmup: 'วอร์มอัป',
  main: 'ช่วงหลัก',
  cooldown: 'คูลดาวน์',
}

export function prescriptionLabel(item: ExercisePrescription) {
  const { target, preferredZones } = item
  const goal = target.mode === 'reps' ? `${target.reps} ครั้ง`
    : target.durationSeconds ? formatDuration(target.durationSeconds) : 'จับเวลา'
  const parts = [`${item.sets} เซ็ต × ${goal}`]
  if (item.restSeconds) parts.push('พักระหว่างเซ็ต ' + formatDuration(item.restSeconds))
  if (item.restAfterExerciseSeconds) parts.push('พักก่อนท่าถัดไป ' + formatDuration(item.restAfterExerciseSeconds))
  if (preferredZones) parts.push(`โซน ${preferredZones.min}–${preferredZones.max}`)
  if (item.notes) parts.push(item.notes)
  return parts.join(' · ')
}
