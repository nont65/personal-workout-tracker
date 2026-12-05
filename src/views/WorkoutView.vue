<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue'
import { computed, nextTick, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRouter } from 'vue-router'
import { useWorkout } from '../composables/workout'
import { useScreenAwake } from '../composables/screen-awake'
import { useSetTimer } from '../composables/set-timer'
import { exerciseAt, formatSetResult, formatTarget, validateActualSet, type HistoryEntry } from '../domain/session'
import { phaseNames } from './workout-labels'

const router = useRouter()
const { state, saving, save, discard, restSeconds, controlRest, alertStatus } = useWorkout()
const active = computed(() => state.value?.active)
const wakeLockMessage = useScreenAwake(computed(() => !!active.value && !!state.value?.plan?.settings.keepScreenAwake))
const setTimerPrimary = {
  idle: 'เริ่มจับเวลา', running: 'พักชั่วคราว', paused: 'จับต่อ', stopped: 'เริ่มจับใหม่', completed: 'เริ่มจับใหม่',
}
const restPrimary = {
  idle: 'เริ่มพัก', running: 'หยุดชั่วคราว', paused: 'ทำต่อ', completed: 'ไปเซ็ตถัดไป',
}
const position = computed(() => {
  const session = active.value
  if (session?.step === 'working') return session.current
  if (session?.step === 'rest') return session.next
})
const current = computed(() => position.value && active.value && exerciseAt(active.value.snapshot, position.value))
const stepHeading = ref<HTMLElement>()
const repsInput = ref<HTMLInputElement>()
const editingReps = ref(false)
const reps = ref<number | ''>('')
const recordedSeconds = ref<number>()
const zone = ref<number | ''>('')
const validation = ref('')
const stepKey = computed(() => JSON.stringify([active.value?.id, active.value?.step, position.value]))
const targetReps = computed(() => {
  const target = current.value?.target
  return target && target.mode !== 'duration' ? target.reps : undefined
})
const targetSeconds = computed(() => {
  const target = current.value?.target
  return target && target.mode !== 'reps' ? (target.durationSeconds ?? 0) : 0
})
const {
  seconds: setSeconds, status: setTimerStatus, start: startSetTimer,
  pause: pauseSetTimer, stop: stopSetTimer, reset: resetSetTimer,
} = useSetTimer(targetSeconds, (seconds) => {
  recordedSeconds.value = seconds
  validation.value = ''
})

watch(stepKey, () => {
  resetSetTimer()
  editingReps.value = false
  reps.value = ''
  recordedSeconds.value = undefined
  zone.value = ''
  validation.value = ''
  stepHeading.value?.focus()
}, { flush: 'post' })

onBeforeRouteLeave(() => {
  if (saving.value) return false
  return !active.value || window.confirm('กลับออกจากหน้าออกกำลังกายหรือไม่ ทำต่อได้จากความคืบหน้าที่บันทึกไว้')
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
  if (seconds === undefined && setTimerStatus.value !== 'completed') {
    validation.value = 'จับเวลาอย่างน้อย 1 วินาทีก่อนบันทึก'
  }
}

async function editReps() {
  if (targetReps.value === undefined) return
  reps.value = targetReps.value
  editingReps.value = true
  await nextTick()
  repsInput.value?.focus()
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

  const repsToSave = editingReps.value ? reps.value : targetReps.value
  const actual = {
    actualReps: repsToSave === '' ? undefined : repsToSave,
    actualDurationSeconds: exercise.target.mode === 'reps' ? undefined : recordedSeconds.value,
    heartRateZone: exercise.kind !== 'cardio' || zone.value === '' ? undefined : zone.value,
  }
  validation.value = validateActualSet(exercise, actual) ?? ''
  if (!validation.value) {
    await save({ kind: 'log', id: session.id, position: session.current, actual })
  }
}

async function skip() {
  const session = active.value
  if (session?.step === 'working' && window.confirm('ข้ามเซ็ตที่เหลือของท่านี้หรือไม่')) {
    await save({ kind: 'skip-exercise', id: session.id, position: session.current })
  }
  if (session?.step === 'rest') {
    await save({ kind: 'skip-rest', id: session.id, position: session.next })
  }
}

function useRestPrimary() {
  const session = active.value
  if (session?.step !== 'rest') return
  const { status } = session.timer
  if (status === 'completed') void skip()
  else controlRest(status === 'idle' ? 'start' : status === 'running' ? 'pause' : 'resume')
}

async function finish(outcome: HistoryEntry['outcome']) {
  const session = active.value
  if (!session) return
  if (outcome === 'endedEarly' && !window.confirm('จบก่อนกำหนดและเก็บเฉพาะผลที่บันทึกไว้หรือไม่')) return
  if (await save({ kind: 'finish', id: session.id, now: new Date(), outcome })) {
    await router.push({ name: 'history' })
  }
}

async function cancel() {
  if (await discard()) await router.push({ name: 'today' })
}
</script>

<template>
  <RouterLink :to="{ name: 'today' }">กลับหน้าวันนี้</RouterLink>
  <h1>ออกกำลังกาย</h1>
  <template v-if="active">
    <p>{{ active.snapshot.templateName }}</p>
    <p v-if="wakeLockMessage" role="status">{{ wakeLockMessage }}</p>
    <form v-if="active.step === 'working' && current" class="empty-state workout-panel" novalidate @submit.prevent="record">
      <p class="eyebrow">{{ phaseNames[active.current.phase] }}</p>
      <h2 ref="stepHeading" tabindex="-1">{{ current.name }}</h2>
      <p>เซ็ตที่ {{ active.current.setNumber }} จาก {{ current.sets }}</p>
      <p class="workout-target">เป้าหมาย {{ formatTarget(current.target) }}</p>
      <div v-if="targetSeconds > 0" class="set-stopwatch" role="group" aria-labelledby="set-stopwatch-label">
        <p id="set-stopwatch-label">จับเวลาเซ็ต</p>
        <p role="timer" aria-label="เวลาเซ็ตคงเหลือ">{{ setSeconds }} วินาที</p>
        <p v-if="recordedSeconds !== undefined" role="status">จับเวลาได้ {{ recordedSeconds }} วินาที</p>
        <div class="library-actions">
          <UButton v-if="recordedSeconds !== undefined" type="submit" :disabled="saving">บันทึกเซ็ต</UButton>
          <UButton v-else type="button" :disabled="saving" @click="useSetTimerPrimary">{{ setTimerPrimary[setTimerStatus] }}</UButton>
          <UButton v-if="setTimerStatus === 'running' || setTimerStatus === 'paused'" type="button" color="neutral" variant="outline" :disabled="saving" @click="stopSet">หยุดเวลา</UButton>
        </div>
      </div>
      <p v-if="current.instructions" class="workout-copy">{{ current.instructions }}</p>
      <p v-if="current.exerciseNotes" class="workout-copy">{{ current.exerciseNotes }}</p>
      <p v-if="current.prescriptionNotes" class="workout-copy">{{ current.prescriptionNotes }}</p>
      <p v-if="current.mediaUrl && /^https:/i.test(current.mediaUrl)">
        <a :href="current.mediaUrl" target="_blank" rel="noopener noreferrer">เปิดสื่อคำแนะนำ (แท็บใหม่)</a>
      </p>

      <template v-if="targetReps !== undefined">
        <div v-if="!editingReps" class="library-actions mb-3">
          <span>จำนวนครั้งที่ทำจริง {{ targetReps }} ครั้ง</span>
          <UButton type="button" color="neutral" variant="outline" :disabled="saving" @click="editReps">แก้ไขจำนวนครั้ง</UButton>
        </div>
        <template v-else>
          <label for="actual-reps">จำนวนครั้งที่ทำจริง</label>
          <input id="actual-reps" ref="repsInput" v-model.number="reps" type="number" inputmode="numeric" min="1" step="1" required :disabled="saving">
        </template>
      </template>
      <template v-if="current.kind === 'cardio'">
        <label for="actual-zone">โซนหัวใจ (เว้นได้)</label>
        <p v-if="current.preferredZones" id="preferred-zones">โซนแนะนำ {{ current.preferredZones.min }}–{{ current.preferredZones.max }}</p>
        <select id="actual-zone" v-model="zone" :disabled="saving" :aria-describedby="current.preferredZones ? 'preferred-zones' : undefined">
          <option value="">ไม่ระบุ</option>
          <option v-for="value in 5" :key="value" :value="value">{{ value }}</option>
        </select>
      </template>
      <p v-if="validation" role="alert">{{ validation }}</p>
      <div class="workout-actions">
        <UButton v-if="current.target.mode === 'reps'" block type="submit" :disabled="saving">บันทึกเซ็ต</UButton>
        <UButton color="neutral" variant="outline" type="button" :disabled="saving" @click="skip">ข้ามท่านี้</UButton>
      </div>
    </form>
    <section v-else-if="active.step === 'rest' && current" class="empty-state workout-panel">
      <h2 ref="stepHeading" tabindex="-1">{{ active.restKind === 'exercise' ? 'พักก่อนท่าถัดไป' : 'พักระหว่างเซ็ต' }}</h2>
      <p>เวลาพักตามแผน {{ active.timer.durationMs / 1000 }} วินาที</p>
      <p role="timer" aria-label="เวลาพักคงเหลือ" class="rest-clock">{{ restSeconds }} <small class="text-base">วินาที</small></p>
      <p v-if="active.timer.status === 'paused'">หยุดพักชั่วคราว</p>
      <p v-if="active.timer.status === 'completed'" role="status">ครบเวลาพัก</p>
      <p v-if="active.timer.status === 'completed' && alertStatus" role="status">{{ alertStatus }}</p>
      <p>ถัดไป {{ current.name }} · เซ็ตที่ {{ active.next.setNumber }} จาก {{ current.sets }}</p>
      <div class="workout-actions">
        <UButton block type="button" :disabled="saving" @click="useRestPrimary">{{ active.timer.status === 'completed' && active.restKind === 'exercise' ? 'ไปท่าถัดไป' : restPrimary[active.timer.status] }}</UButton>
        <UButton color="neutral" variant="outline" v-if="active.timer.status !== 'idle'" type="button" :disabled="saving" @click="controlRest('reset')">รีเซ็ต</UButton>
        <UButton color="neutral" variant="outline" v-if="active.timer.status !== 'completed'" type="button" :disabled="saving" @click="skip">ข้ามพัก</UButton>
      </div>
    </section>
    <section v-else-if="active.step === 'readyToFinish'" class="empty-state workout-panel">
      <h2 ref="stepHeading" tabindex="-1">พร้อมจบการออกกำลังกาย</h2>
      <p v-if="active.results.length === 1 && active.results[0]?.status === 'done'">บันทึกแล้ว {{ formatSetResult(active.results[0]) }}</p>
      <p v-else>จัดการครบ {{ active.results.length }} เซ็ตแล้ว</p>
      <div class="workout-actions">
        <UButton block type="button" :disabled="saving" @click="finish('completed')">จบการออกกำลังกาย</UButton>
      </div>
    </section>
    <p v-else role="alert">ไม่พบรายละเอียดของเซ็ตที่กำลังทำ</p>

    <details class="workout-session-actions">
      <summary>ตัวเลือกเซสชัน</summary>
      <div class="library-actions">
        <UButton color="neutral" variant="outline" v-if="active.step !== 'readyToFinish'" type="button" :disabled="saving" @click="finish('endedEarly')">จบก่อนกำหนด</UButton>
        <UButton color="error" variant="soft" type="button" :disabled="saving" @click="cancel">ยกเลิกเซสชัน</UButton>
      </div>
    </details>
  </template>
  <p v-else>ไม่มีเซสชันที่กำลังทำอยู่</p>
</template>
