import type { Phase } from '../domain/types'

export const phaseNames: Record<Phase, string> = {
  warmup: 'วอร์มอัป',
  main: 'ช่วงหลัก',
  cooldown: 'คูลดาวน์',
}
