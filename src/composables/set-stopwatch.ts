import { computed, ref, watch } from 'vue'

export function useSetStopwatch() {
  const status = ref<'idle' | 'running' | 'paused' | 'stopped'>('idle')
  const elapsedMs = ref(0)
  let startedAt = 0
  let accumulatedMs = 0

  const seconds = computed(() => Math.floor(elapsedMs.value / 1000))

  function tick() {
    elapsedMs.value = accumulatedMs + Math.max(0, Date.now() - startedAt)
  }

  watch(status, (current, _, onCleanup) => {
    if (current !== 'running') return
    const interval = setInterval(tick, 200)
    onCleanup(() => clearInterval(interval))
  }, { flush: 'sync' })

  function reset() {
    status.value = 'idle'
    accumulatedMs = 0
    elapsedMs.value = 0
  }

  function start() {
    if (status.value === 'running') return
    if (status.value === 'stopped') reset()
    startedAt = Date.now()
    status.value = 'running'
  }

  function pause() {
    if (status.value !== 'running') return
    tick()
    accumulatedMs = elapsedMs.value
    status.value = 'paused'
  }

  function stop() {
    pause()
    status.value = 'stopped'
    return seconds.value
  }

  return { seconds, status, start, pause, stop, reset }
}
