export function splitDuration(seconds: number) {
  return {
    hours: Math.floor(seconds / 3600),
    minutes: Math.floor(seconds / 60) % 60,
    seconds: seconds % 60,
  }
}

export function durationParts(seconds: number): { value: string; unit: string } {
  if (seconds < 60) return { value: String(seconds), unit: 'วินาที' }

  const { hours, minutes: wholeMinutes, seconds: wholeSeconds } = splitDuration(seconds)
  const minutes = String(wholeMinutes).padStart(2, '0')
  const remainder = String(wholeSeconds).padStart(2, '0')
  if (hours === 0) return { value: `${minutes}:${remainder}`, unit: 'นาที' }

  return { value: `${String(hours).padStart(2, '0')}:${minutes}:${remainder}`, unit: 'ชั่วโมง' }
}

export function formatDuration(seconds: number): string {
  const { value, unit } = durationParts(seconds)
  return `${value} ${unit}`
}
