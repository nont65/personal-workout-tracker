let audio: AudioContext | undefined

export function supportsRestSound(): boolean {
  return typeof window.AudioContext === 'function'
}

export function supportsRestVibration(): boolean {
  // Desktop Chromium may expose vibrate() even without vibration hardware.
  return /\bAndroid\b/i.test(navigator.userAgent) && typeof navigator.vibrate === 'function'
}

export async function prepareRestSound(): Promise<boolean> {
  try {
    if (!supportsRestSound()) return false
    audio ??= new AudioContext()
    if (audio.state !== 'running') await audio.resume()
    return audio.state === 'running'
  } catch {
    return false
  }
}

export function playRestSound(): boolean {
  if (audio?.state !== 'running') return false

  try {
    const output = audio.createGain()
    const oscillator = audio.createOscillator()
    oscillator.frequency.value = 660
    const start = audio.currentTime
    output.gain.setValueAtTime(0.12, start)
    output.gain.exponentialRampToValueAtTime(0.001, start + 0.22)
    oscillator.connect(output)
    output.connect(audio.destination)
    oscillator.onended = () => {
      oscillator.disconnect()
      output.disconnect()
    }
    oscillator.start(start)
    oscillator.stop(start + 0.22)
    return true
  } catch {
    return false
  }
}

export function vibrateRestAlert(): boolean {
  try {
    return navigator.vibrate?.(220) === true
  } catch {
    return false
  }
}
