import { afterEach, expect, it, vi } from 'vitest'
import { supportsRestSound, supportsRestVibration } from '../src/composables/rest-alerts'

afterEach(() => vi.unstubAllGlobals())

it.each([
  ['Android', true, true],
  ['Android', false, false],
  ['iPhone', false, false],
  ['Macintosh', true, false],
])('checks rest vibration support for %s with API availability %s', (userAgent, hasVibrate, expected) => {
  vi.stubGlobal('navigator', { userAgent, vibrate: hasVibrate ? vi.fn() : undefined })
  expect(supportsRestVibration()).toBe(expected)
})

it('checks for a usable Web Audio constructor', () => {
  vi.stubGlobal('window', {})
  expect(supportsRestSound()).toBe(false)
  vi.stubGlobal('window', { AudioContext: class {} })
  expect(supportsRestSound()).toBe(true)
})
