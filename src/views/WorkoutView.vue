<script setup lang="ts">
import UAlert from '@nuxt/ui/components/Alert.vue'
import UButton from '@nuxt/ui/components/Button.vue'
import UProgress from '@nuxt/ui/components/Progress.vue'
import UIcon from '@nuxt/ui/components/Icon.vue'
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRouter } from 'vue-router'
import { useWorkout } from '../composables/workout'
import { useScreenAwake } from '../composables/screen-awake'
import { useSetTimer } from '../composables/set-timer'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import { durationParts } from '../domain/duration-format'
import { exerciseAt, exerciseProgress, validateActualSet, type HistoryEntry } from '../domain/session'
import ExerciseProgress from './ExerciseProgress.vue'
import { phaseNames } from './workout-labels'

const SessionMenu = defineAsyncComponent(() => import('./SessionMenu.vue'))
const router = useRouter()
const { state, saving, save, restSeconds, controlRest, alertStatus, prepareWorkoutSound } = useWorkout()
const active = computed(() => state.value?.active)
const encouragements = [
  'วันนี้คุณให้เวลากับตัวเองแล้ว',
  'ค่อย ๆ สร้างความแข็งแรงไปทีละวัน',
  'ทุกครั้งที่กลับมาฝึกคือความก้าวหน้า',
  'ให้เครดิตตัวเองกับสิ่งที่ทำได้วันนี้',
  'ทำเท่าที่ไหวก็นับว่าได้ดูแลตัวเอง',
  'ขอบคุณตัวเองที่มาออกกำลังกายวันนี้',
  'ภูมิใจกับความตั้งใจของตัวเองได้เลย',
  'ก้าวเล็ก ๆ วันนี้ก็มีความหมาย',
  'วันนี้ทุ่มเทแล้ว พักได้อย่างสบายใจ',
  'ดีใจที่คุณกลับมาดูแลตัวเองอีกครั้ง',
]
const summary = computed(() => {
  const session = active.value
  if (session?.step !== 'readyToFinish') return
  // Pick from the random session ID so revisiting the same workout keeps its message.
  const hash = [...session.id].reduce((value, character) => (Math.imul(value, 31) + character.charCodeAt(0)) >>> 0, 0)
  return { ...exerciseProgress(session), message: encouragements[hash % encouragements.length] }
})
const wakeLockMessage = useScreenAwake(computed(() => !!active.value && !!state.value?.plan?.settings.keepScreenAwake))
const setTimerPrimary = {
  idle: 'เริ่มจับเวลา', running: 'พักชั่วคราว', paused: 'จับต่อ', stopped: 'เริ่มจับใหม่', completed: 'เริ่มจับใหม่',
}
const restPrimary = {
  idle: 'เริ่มพัก', running: 'หยุดชั่วคราว', paused: 'ทำต่อ', completed: 'ไปเซ็ตถัดไป',
}
const restIcons = {
  idle: 'i-lucide-play', running: 'i-lucide-pause', paused: 'i-lucide-play', completed: 'i-lucide-arrow-right',
}
const position = computed(() => {
  const session = active.value
  if (session?.step === 'working') return session.current
  if (session?.step === 'rest') return session.next
})
const current = computed(() => position.value && active.value && exerciseAt(active.value.snapshot, position.value))
const stepHeading = ref<HTMLElement>()
const confirmation = ref<InstanceType<typeof ConfirmDialog>>()
const sessionMenu = ref<{ triggerElement: () => HTMLElement | undefined }>()
const todayLink = ref<{ $el: HTMLElement }>()
const restSkip = ref<{ $el: HTMLElement }>()
const restPrimaryButton = ref<{ $el: HTMLElement }>()
const keyboardOpen = ref(false)
const help = ref<HTMLDialogElement>()
const helpOpen = ref(false)
const previewFailed = ref(false)

function openHelp() {
  if (!help.value) return
  previewFailed.value = false
  help.value.showModal()
  helpOpen.value = true
}
const reps = ref<number | ''>('')
const recordedSeconds = ref<number>()
const zone = ref<number | ''>('')
const validation = ref('')
const stepKey = computed(() => JSON.stringify([active.value?.id, active.value?.step, position.value]))
const targetReps = computed(() => {
  const target = current.value?.target
  return target && target.mode !== 'duration' ? target.reps : undefined
})
const mediaUrl = computed(() => {
  const url = current.value?.mediaUrl
  return url && /^https:/i.test(url) ? url : undefined
})
const hasHelp = computed(() => !!(current.value?.instructions || current.value?.exerciseNotes || current.value?.prescriptionNotes || mediaUrl.value))
const targetSeconds = computed(() => {
  const target = current.value?.target
  return target && target.mode !== 'reps' ? (target.durationSeconds ?? 0) : 0
})
const {
  seconds: setSeconds, status: setTimerStatus, start: startSetTimer,
  pause: pauseSetTimer, stop: stopSetTimer, reset: resetSetTimer,
} = useSetTimer(targetSeconds, (seconds) => {
  const timerActionHadFocus = document.activeElement?.closest('.workout-primary-row')
  recordedSeconds.value = seconds
  validation.value = ''
  if (timerActionHadFocus) void nextTick(() => {
    if (document.activeElement === document.body) document.getElementById('save-set')?.focus()
  })
})
const setReadout = computed(() => durationParts(setSeconds.value))
const restReadout = computed(() => durationParts(restSeconds.value))

watch(() => active.value?.step === 'rest' ? active.value.timer.status : undefined, async (status) => {
  if (status !== 'completed' || document.activeElement !== restSkip.value?.$el) return
  await nextTick()
  if (document.activeElement === document.body) restPrimaryButton.value?.$el.focus()
})

function syncViewport() {
  const viewport = window.visualViewport
  keyboardOpen.value = !!viewport && viewport.scale === 1 && window.innerHeight - viewport.height > 100
}

onMounted(() => window.visualViewport?.addEventListener('resize', syncViewport))
onUnmounted(() => window.visualViewport?.removeEventListener('resize', syncViewport))

watch(stepKey, () => {
  resetSetTimer()
  help.value?.close()
  reps.value = targetReps.value ?? ''
  recordedSeconds.value = undefined
  zone.value = ''
  validation.value = ''
  stepHeading.value?.focus({ preventScroll: true })
  stepHeading.value?.closest('.workout-content')?.scrollTo(0, 0)
}, { flush: 'post', immediate: true })

onBeforeRouteLeave(() => {
  if (saving.value) return false
  if (!active.value) return true
  return confirmation.value?.ask({
    title: 'ออกจากหน้าฝึกหรือไม่',
    description: 'ทำต่อได้จากความคืบหน้าที่บันทึกไว้',
    cancelLabel: 'อยู่หน้าฝึกต่อ',
    confirmLabel: 'ออกจากหน้าฝึก',
  }, todayLink.value?.$el) ?? false
})

function useSetTimerPrimary() {
  if (setTimerStatus.value === 'running') {
    pauseSetTimer()
    return
  }
  if (setTimerStatus.value !== 'paused') {
    recordedSeconds.value = undefined
    validation.value = ''
  }
  startSetTimer()
}

function stopSet() {
  const seconds = stopSetTimer()
  if (seconds !== undefined) void nextTick(() => document.getElementById('save-set')?.focus())
  if (seconds === undefined && setTimerStatus.value !== 'completed') {
    validation.value = 'จับเวลาอย่างน้อย 1 วินาทีก่อนบันทึก'
  }
}

function adjustReps(delta: number) {
  const value = reps.value
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    reps.value = targetReps.value ?? ''
    return
  }
  reps.value = Math.min(Number.MAX_SAFE_INTEGER, Math.max(1, value + delta))
}

async function record() {
  const session = active.value
  const exercise = current.value
  if (session?.step !== 'working' || !exercise) return
  if (exercise.target.mode !== 'reps' && recordedSeconds.value === undefined) {
    validation.value = targetSeconds.value > 0
      ? 'จับเวลาให้ครบ หรือกดหยุดหลังจับเวลาอย่างน้อย 1 วินาที'
      : 'กำหนดเวลาเป้าหมายในเทมเพลต แล้วเริ่มเซสชันใหม่เพื่อใช้ตัวนับถอยหลัง'
    return
  }

  const actual = {
    actualReps: reps.value === '' ? undefined : reps.value,
    actualDurationSeconds: exercise.target.mode === 'reps' ? undefined : recordedSeconds.value,
    heartRateZone: exercise.kind !== 'cardio' || zone.value === '' ? undefined : zone.value,
  }
  validation.value = validateActualSet(exercise, actual) ?? ''
  if (!validation.value) {
    const nextRestSeconds = session.current.setNumber === exercise.sets ? exercise.restAfterExerciseSeconds ?? 0 : exercise.restSeconds
    if (nextRestSeconds > 0) prepareWorkoutSound()
    await save({ kind: 'log', id: session.id, position: session.current, actual })
  }
}

async function skip(event?: MouseEvent) {
  if (saving.value) return
  const session = active.value
  if (session?.step === 'working' && await confirmation.value?.ask({
    title: 'ข้ามท่านี้หรือไม่',
    description: 'เซ็ตที่เหลือของท่านี้จะถูกข้าม ผลที่บันทึกแล้วจะยังอยู่ในประวัติ',
    cancelLabel: 'ทำท่านี้ต่อ',
    confirmLabel: 'ข้ามท่านี้',
  }, event?.currentTarget instanceof HTMLElement ? event.currentTarget : undefined)) {
    await save({ kind: 'skip-exercise', id: session.id, position: session.current })
  }
  if (session?.step === 'rest') {
    await save({ kind: 'skip-rest', id: session.id, position: session.next })
  }
}

function useRestPrimary() {
  if (saving.value) return
  const session = active.value
  if (session?.step !== 'rest') return
  const { status } = session.timer
  if (status === 'completed') void skip()
  else controlRest(status === 'idle' ? 'start' : status === 'running' ? 'pause' : 'resume')
}

async function finish(outcome: HistoryEntry['outcome']) {
  const session = active.value
  if (!session) return
  if (outcome === 'endedEarly' && !await confirmation.value?.ask({
    title: 'จบการออกกำลังกายก่อนกำหนดหรือไม่',
    description: 'แอปจะเก็บเฉพาะผลที่บันทึกไว้ในประวัติ',
    cancelLabel: 'ออกกำลังกายต่อ',
    confirmLabel: 'จบก่อนกำหนด',
  }, sessionMenu.value?.triggerElement())) return
  if (await save({ kind: 'finish', id: session.id, now: new Date(), outcome })) {
    await router.push({ name: 'history', query: { session: session.id } })
  }
}

async function cancel() {
  const session = active.value
  if (!session || !await confirmation.value?.ask({
    title: 'ยกเลิกเซสชันหรือไม่',
    description: 'แอปจะล้างความคืบหน้าของเซสชันนี้',
    cancelLabel: 'ออกกำลังกายต่อ',
    confirmLabel: 'ยกเลิกเซสชัน',
    destructive: true,
  }, sessionMenu.value?.triggerElement())) return
  if (await save({ kind: 'discard', id: session.id })) await router.push({ name: 'today' })
}
</script>

<template>
  <ConfirmDialog ref="confirmation" />
  <div class="ui-row workout-header">
    <UButton ref="todayLink" :to="{ name: 'today' }" variant="ghost" icon="i-lucide-arrow-left">วันนี้</UButton>
    <SessionMenu v-if="active" ref="sessionMenu" :can-finish-early="active.step !== 'readyToFinish'" :disabled="saving"
      @finish-early="finish('endedEarly')" @cancel="cancel" />
  </div>
  <div v-if="active" class="workout-screen" :class="{ 'workout-keyboard': keyboardOpen }">
    <form v-if="active.step === 'working' && current" class="workout-panel" novalidate @submit.prevent="record">
      <div class="workout-content">
        <div class="workout-details">
          <div class="ui-row workout-heading">
            <div>
              <h1 ref="stepHeading" tabindex="-1">{{ current.name }}</h1>
              <p>{{ phaseNames[active.current.phase] }}</p>
              <p>เซ็ตที่ {{ active.current.setNumber }} จาก {{ current.sets }}</p>
            </div>
            <UButton v-if="hasHelp" type="button" variant="outline" icon="i-lucide-info" class="size-11 justify-center p-0"
              aria-label="วิธีทำท่านี้" aria-haspopup="dialog" @click="openHelp" />
          </div>
          <div v-if="targetSeconds > 0 && recordedSeconds === undefined" class="workout-readout">
            <p id="set-stopwatch-label">{{ setTimerStatus === 'idle' ? 'พร้อมจับเวลา' : setTimerStatus === 'paused' ? 'พักชั่วคราว' : 'เวลาที่เหลือ' }}</p>
            <p role="timer" aria-labelledby="set-stopwatch-label">
              <span class="workout-number block">{{ setReadout.value }}</span>
              <span class="mt-1 block">{{ setReadout.unit }}</span>
            </p>
          </div>
          <div v-if="targetReps !== undefined" class="workout-readout">
            <label for="actual-reps">จำนวนครั้งที่ทำจริง</label>
            <div class="rep-controls">
              <UButton type="button" variant="outline" icon="i-lucide-minus" aria-label="ลดจำนวนครั้ง" :disabled="saving || reps === 1" @click="adjustReps(-1)" />
              <input id="actual-reps" v-model.number="reps" class="workout-number" type="number" inputmode="numeric" min="1" step="1" required :disabled="saving">
              <UButton type="button" variant="outline" icon="i-lucide-plus" aria-label="เพิ่มจำนวนครั้ง" :disabled="saving || reps === Number.MAX_SAFE_INTEGER" @click="adjustReps(1)" />
            </div>
            <p>ครั้ง</p>
          </div>
          <p v-if="targetReps === undefined && targetSeconds <= 0">กำหนดเวลาเป้าหมายในเทมเพลต แล้วเริ่มเซสชันใหม่เพื่อใช้ตัวนับถอยหลัง</p>
          <template v-if="current.kind === 'cardio'">
            <label for="actual-zone">โซนหัวใจ (เว้นได้)</label>
            <p v-if="current.preferredZones" id="preferred-zones">โซนแนะนำ {{ current.preferredZones.min }} ถึง {{ current.preferredZones.max }}</p>
            <select id="actual-zone" v-model="zone" :disabled="saving" :aria-describedby="current.preferredZones ? 'preferred-zones' : undefined">
              <option value="">ไม่ระบุ</option>
              <option v-for="value in 5" :key="value" :value="value">{{ value }}</option>
            </select>
          </template>
          <UAlert v-if="validation" class="mb-3" role="alert" variant="soft" color="error" :title="validation" />
        </div>
        <p class="workout-plan-name">{{ active.snapshot.templateName }}</p>
        <ExerciseProgress :session="active" />
        <UAlert v-if="wakeLockMessage" class="mt-3" role="status" variant="soft" color="warning" :title="wakeLockMessage" />
      </div>
      <div class="workout-actions workout-card-actions">
        <div class="workout-primary-row">
          <UButton v-if="current.target.mode === 'reps' || recordedSeconds !== undefined" id="save-set" block icon="i-lucide-check" type="submit" :disabled="saving">บันทึกเซ็ต</UButton>
          <UButton v-else-if="targetSeconds > 0" block :icon="setTimerStatus === 'running' ? 'i-lucide-pause' : 'i-lucide-play'" type="button" :disabled="saving" @click="useSetTimerPrimary">{{ setTimerPrimary[setTimerStatus] }}</UButton>
          <UButton v-if="setTimerStatus === 'running' || setTimerStatus === 'paused'" type="button" icon="i-lucide-square" color="neutral" variant="outline" :disabled="saving" @click="stopSet">หยุดเวลา</UButton>
        </div>
        <UButton color="neutral" variant="ghost" icon="i-lucide-skip-forward" type="button" :disabled="saving" @click="skip">ข้ามท่านี้</UButton>
      </div>
    </form>
    <section v-else-if="active.step === 'rest' && current" class="workout-panel workout-rest">
      <div class="workout-content">
        <div class="workout-details">
          <h1 ref="stepHeading" class="rest-heading" tabindex="-1">{{ active.restKind === 'exercise' ? 'พักก่อนท่าถัดไป' : 'พักระหว่างเซ็ต' }}</h1>
          <div class="workout-readout">
            <p id="rest-clock-label" aria-live="polite">{{ active.timer.status === 'completed' ? 'ครบเวลาพัก' : active.timer.status === 'paused' ? 'หยุดพักชั่วคราว' : 'เวลาพักที่เหลือ' }}</p>
            <p role="timer" aria-labelledby="rest-clock-label">
              <span class="workout-number block">{{ restReadout.value }}</span>
              <span class="block">{{ restReadout.unit }}</span>
            </p>
            <UProgress aria-hidden="true" :model-value="restSeconds" :max="Math.ceil(active.timer.durationMs / 1000)"
              :ui="{ base: 'workout-rest-track', indicator: 'transition-none' }" />
          </div>
          <div class="ui-row workout-next">
            <div>
              <p>ถัดไป <strong>{{ current.name }}</strong></p>
              <p class="workout-next-set">เซ็ตที่ {{ active.next.setNumber }} จาก {{ current.sets }}</p>
            </div>
            <UButton v-if="hasHelp" type="button" variant="outline" icon="i-lucide-info" class="size-11 justify-center p-0"
              aria-label="วิธีทำท่าถัดไป" aria-haspopup="dialog" @click="openHelp" />
          </div>
        </div>
        <UAlert v-if="active.timer.status === 'completed' && alertStatus" class="my-3" role="status" variant="soft" color="warning" :title="alertStatus" />
        <p class="workout-plan-name">{{ active.snapshot.templateName }}</p>
        <ExerciseProgress :session="active" />
        <UAlert v-if="wakeLockMessage" class="mt-3" role="status" variant="soft" color="warning" :title="wakeLockMessage" />
      </div>
      <div class="workout-actions">
        <UButton ref="restPrimaryButton" block type="button" :icon="restIcons[active.timer.status]" :aria-disabled="saving" @click="useRestPrimary">{{ active.timer.status === 'completed' && active.restKind === 'exercise' ? 'ไปท่าถัดไป' : restPrimary[active.timer.status] }}</UButton>
        <UButton color="neutral" variant="outline" v-if="active.timer.status !== 'idle'" type="button" :aria-disabled="saving" @click="controlRest('reset')">รีเซ็ต</UButton>
        <UButton v-if="active.timer.status !== 'completed'" ref="restSkip" color="neutral" variant="outline" type="button" :aria-disabled="saving" @click="skip">ข้ามพัก</UButton>
      </div>
    </section>
    <section v-else-if="summary" class="workout-panel">
      <div class="workout-content workout-finish-content">
        <section class="empty-state workout-celebration" aria-labelledby="workout-encouragement">
          <span class="workout-celebration-icon" aria-hidden="true">
            <UIcon name="i-lucide-sparkles" class="size-7" />
          </span>
          <h1 id="workout-encouragement" ref="stepHeading" tabindex="-1">พร้อมบันทึกผล</h1>
          <p>{{ summary.message }}</p>
          <dl class="workout-summary">
            <div><dt>ทำครบ</dt><dd>{{ summary.completed }} ท่า</dd></div>
            <div><dt>ข้าม</dt><dd>{{ summary.skipped }} ท่า</dd></div>
          </dl>
        </section>
      </div>
      <div class="workout-actions workout-finish-actions">
        <UButton block icon="i-lucide-check" type="button" :disabled="saving" @click="finish('completed')">บันทึกและจบการออกกำลังกาย</UButton>
      </div>
    </section>
    <UAlert v-else role="alert" variant="soft" color="error" title="ไม่พบรายละเอียดของเซ็ตที่กำลังทำ" />
    <dialog v-if="current" ref="help" class="ui-dialog" aria-labelledby="exercise-help-title" @close="helpOpen = false">
      <div class="ui-row">
        <h2 id="exercise-help-title">วิธีทำ {{ current.name }}</h2>
        <UButton type="button" icon="i-lucide-x" variant="ghost" aria-label="ปิด" autofocus @click="help?.close()" />
      </div>
      <p v-if="current.instructions" class="workout-copy">{{ current.instructions }}</p>
      <p v-if="current.exerciseNotes" class="workout-copy">{{ current.exerciseNotes }}</p>
      <p v-if="current.prescriptionNotes" class="workout-copy">{{ current.prescriptionNotes }}</p>
      <template v-if="helpOpen && mediaUrl">
        <img v-if="!previewFailed" :key="mediaUrl" :src="mediaUrl" :alt="`รูปตัวอย่างท่า ${current.name}`"
          referrerpolicy="no-referrer" class="exercise-preview" @error="previewFailed = true">
        <UAlert v-else class="mb-3" role="status" variant="soft" color="neutral" title="แสดงรูปตัวอย่างจากลิงก์นี้ไม่ได้" />
        <a :href="mediaUrl" target="_blank" rel="noopener noreferrer">เปิดสื่อคำแนะนำ (แท็บใหม่)</a>
      </template>
    </dialog>
  </div>
  <section v-else>
    <h1>ออกกำลังกาย</h1>
    <p>ไม่มีเซสชันที่กำลังทำอยู่</p>
  </section>
</template>
