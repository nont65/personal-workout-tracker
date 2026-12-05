import { computed, ref, watch, type Ref } from 'vue'

export function useSetTimer(targetSeconds: Readonly<Ref<number>>, onResult: (seconds: number) => void) {
  const status = ref<'idle' | 'running' | 'paused' | 'stopped' | 'completed'>('idle')
  const elapsedMs = ref(0)
  let startedAt = 0
  let accumulatedMs = 0

  const targetMs = computed(() => targetSeconds.value * 1000)
  const seconds = computed(() => Math.ceil(Math.max(0, targetMs.value - elapsedMs.value) / 1000))

  function tick() {
    const elapsed = accumulatedMs + Math.max(0, Date.now() - startedAt)
    const limit = targetMs.value
    elapsedMs.value = Math.min(limit, elapsed)
    if (elapsedMs.value === limit) {
      status.value = 'completed'
      onResult(limit / 1000)
    }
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
    if (status.value === 'running' || targetSeconds.value <= 0) return
    if (status.value === 'stopped' || status.value === 'completed') reset()
    startedAt = Date.now()
    status.value = 'running'
  }

  function pause() {
    if (status.value !== 'running') return
    tick()
    if (status.value !== 'running') return
    accumulatedMs = elapsedMs.value
    status.value = 'paused'
  }

  function stop() {
    pause()
    if (status.value !== 'paused') return
    status.value = 'stopped'
    const elapsedSeconds = Math.floor(elapsedMs.value / 1000)
    if (elapsedSeconds > 0) {
      onResult(elapsedSeconds)
      return elapsedSeconds
    }
  }

  return { seconds, status, start, pause, stop, reset }
}
