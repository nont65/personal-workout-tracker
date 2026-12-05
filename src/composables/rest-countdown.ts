import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import { changeRestTimer, remainingRestMs, type RestTimer, type TimerAction } from '../domain/rest-timer'
import type { ActiveSession } from '../domain/session'
import type { WorkoutCommand, WorkoutState } from '../storage/database'
import { playRestSound, prepareRestSound, supportsRestSound, supportsRestVibration, vibrateRestAlert } from './rest-alerts'

type Rest = Extract<ActiveSession, { step: 'rest' }>

export function useRestCountdown(
  state: Readonly<Ref<WorkoutState | undefined>>,
  saving: Readonly<Ref<boolean>>,
  save: (command: WorkoutCommand) => Promise<boolean>,
) {
  const route = useRoute()
  const inWorkout = computed(() => route.name === 'workout')
  const rest = computed(() => {
    const session = state.value?.active
    return session?.step === 'rest' ? session : undefined
  })
  const now = ref(Date.now())
  const visible = ref(false)
  const alertStatus = ref('')
  let observedTimer: RestTimer | undefined
  let interval: number | undefined
  let retryAt = 0
  let visit = 0

  const restSeconds = computed(() => rest.value ? Math.ceil(remainingRestMs(rest.value.timer, now.value) / 1000) : 0)

  async function update(session: Rest, action: TimerAction) {
    const next = changeRestTimer(session.timer, action)
    if (next === session.timer || saving.value) return
    const observed = observedTimer === session.timer
    const currentVisit = visit
    alertStatus.value = ''

    const committed = await save({ kind: 'rest-timer', id: session.id, position: session.next, action })
    if (!committed || !observed || next.status !== 'completed' ||
        currentVisit !== visit || !inWorkout.value || document.visibilityState !== 'visible') return

    const settings = state.value?.plan?.settings
    const unavailable = []
    if (settings?.soundEnabled && supportsRestSound() && !playRestSound()) unavailable.push('เสียง')
    if (settings?.vibrationEnabled && supportsRestVibration() && !vibrateRestAlert()) unavailable.push('การสั่น')
    if (unavailable.length) alertStatus.value = `${unavailable.join('และ')}ไม่พร้อม ใช้สถานะบนหน้าจอได้ค่ะ`
  }

  function checkDeadline() {
    now.value = Date.now()
    const session = rest.value
    const timer = session?.timer
    if (!visible.value || !session || timer?.status !== 'running' ||
        now.value < timer.deadlineMs || now.value < retryAt || saving.value) return

    retryAt = now.value + 1000
    void update(session, { kind: 'expire', now: now.value, runId: timer.runId, deadlineMs: timer.deadlineMs })
  }

  function syncVisibility() {
    visible.value = document.visibilityState === 'visible'
    visit++
  }

  function stopInterval() {
    if (interval !== undefined) {
      window.clearInterval(interval)
      interval = undefined
    }
  }

  watch(inWorkout, () => { visit++ }, { flush: 'sync' })
  watch([rest, inWorkout, visible], () => {
    stopInterval()
    now.value = Date.now()
    retryAt = 0
    const timer = rest.value?.timer
    observedTimer = visible.value && inWorkout.value && timer?.status === 'running' && now.value < timer.deadlineMs
      ? timer : undefined

    if (!visible.value || timer?.status !== 'running') return
    checkDeadline()
    if (inWorkout.value) interval = window.setInterval(checkDeadline, 200)
  }, { flush: 'post' })

  onMounted(() => {
    document.addEventListener('visibilitychange', syncVisibility)
    syncVisibility()
  })

  onUnmounted(() => {
    stopInterval()
    document.removeEventListener('visibilitychange', syncVisibility)
    visit++
  })

  function prepareWorkoutSound() {
    if (state.value?.plan?.settings.soundEnabled) void prepareRestSound()
  }

  function controlRest(kind: 'start' | 'pause' | 'resume' | 'reset') {
    const session = rest.value
    if (!session) return
    if (kind === 'start' || kind === 'resume') prepareWorkoutSound()
    const time = Date.now()
    now.value = time
    void update(session, kind === 'start' ? { kind, now: time, runId: crypto.randomUUID() } : { kind, now: time })
  }

  return { restSeconds, controlRest, prepareWorkoutSound, alertStatus }
}
