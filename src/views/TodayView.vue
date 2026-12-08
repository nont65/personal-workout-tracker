<script setup lang="ts">
import UCard from '@nuxt/ui/components/Card.vue'
import UButton from '@nuxt/ui/components/Button.vue'
import { computed, defineAsyncComponent, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { useWorkout } from '../composables/workout'
import { localDateAt, PLAN_TIME_ZONE, shiftLocalDate } from '../domain/local-date'
import { canShiftWorkout, occupiedScheduleDates } from '../domain/schedule-shift'
import TodayExtraExercise from './TodayExtraExercise.vue'
import ScheduleShiftPanel from './ScheduleShiftPanel.vue'
import { resolveSchedule } from '../domain/schedule'
import ExerciseProgress from './ExerciseProgress.vue'
import { phases } from '../domain/types'
import { phaseNames } from './workout-labels'
import { exerciseAt, supportsSession } from '../domain/session'
import { sourceLabel } from './schedule-labels'

const SessionMenu = defineAsyncComponent(() => import('./SessionMenu.vue'))
const router = useRouter()
const { state, saving, start, discard, prepareWorkoutSound } = useWorkout()
const now = shallowRef(new Date())
const date = computed(() => localDateAt(now.value))
const missedWorkout = computed(() => {
  const current = state.value
  const yesterday = shiftLocalDate(date.value, -1)
  if (current?.plan && yesterday && canShiftWorkout(yesterday, current.plan)
    && !occupiedScheduleDates(current).includes(yesterday)) return yesterday
})
const formatter = new Intl.DateTimeFormat('th-TH', { dateStyle: 'full', timeZone: PLAN_TIME_ZONE })
const resolution = computed(() => state.value?.plan
  ? resolveSchedule(date.value, state.value.plan)
  : { kind: 'unplanned' } as const)
const canStart = computed(() => {
  const plan = state.value?.plan
  const today = resolution.value
  return !!plan && today.kind === 'template' && supportsSession(today.template, plan.exercises)
})

const position = computed(() => {
  const session = state.value?.active
  return session?.step === 'working' ? session.current : session?.step === 'rest' ? session.next : undefined
})
const current = computed(() => position.value && state.value?.active && exerciseAt(state.value.active.snapshot, position.value))
const preview = computed(() => {
  const today = resolution.value
  const plan = state.value?.plan
  if (today.kind !== 'template' || !plan) return []
  return phases.flatMap(phase => {
    const items = today.template.phases[phase]
    return items.length ? [{ phase, names: items.map(item => plan.exercises.find(exercise => exercise.id === item.exerciseId)?.name ?? 'ไม่พบชื่อท่า') }] : []
  })
})

async function begin() {
  const displayedDate = date.value
  now.value = new Date()
  if (await start(displayedDate)) await router.push({ name: 'workout' })
}
</script>

<template>
  <h1>วันนี้</h1>
  <p class="today-date"><time :datetime="date">{{ formatter.format(now) }}</time></p>

  <UCard v-if="state?.active" class="today-card">
    <div class="ui-row">
      <p class="eyebrow">เซสชันค้าง</p>
      <SessionMenu :disabled="saving" @cancel="discard" />
    </div>
    <h2>{{ state.active.snapshot.templateName }}</h2>
    <p v-if="current && position">{{ state.active.step === 'rest' ? 'ถัดไป ' : '' }}{{ current.name }} · เซ็ตที่ {{ position.setNumber }} จาก {{ current.sets }}</p>
    <p v-else-if="state.active.step === 'readyToFinish'">พร้อมจบการออกกำลังกาย</p>
    <ExerciseProgress :session="state.active" />
    <UButton block class="today-primary" icon="i-lucide-play" :to="{ name: 'workout' }" @click="prepareWorkoutSound">ทำต่อ</UButton>
  </UCard>

  <UCard v-else-if="resolution.kind === 'template'" class="today-card">
    <p class="eyebrow">{{ sourceLabel(resolution) }}</p>
    <h2>{{ resolution.template.name }}</h2>
    <p>{{ preview.reduce((count, group) => count + group.names.length, 0) }} ท่า</p>
    <UButton v-if="canStart" block class="today-primary" size="lg" icon="i-lucide-play" type="button" :disabled="saving" @click="begin">เริ่มออกกำลังกาย</UButton>
    <p v-else>ตรวจรายการท่าในเทมเพลตก่อนเริ่ม</p>
    <details v-if="preview.length" class="today-preview ui-disclosure">
      <summary>ดูรายการท่าวันนี้ <span aria-hidden="true">⌄</span></summary>
      <p v-for="group in preview" :key="group.phase"><strong>{{ phaseNames[group.phase] }}</strong> · {{ group.names.join(', ') }}</p>
    </details>
  </UCard>
  <UCard v-else-if="resolution.kind === 'rest'" class="today-card"><h2>วันนี้เป็นวันพัก</h2><p>{{ sourceLabel(resolution) }}</p><UButton :to="{ name: 'plan' }" variant="outline">ดูแผนสัปดาห์นี้</UButton></UCard>
  <p v-else-if="resolution.kind === 'missing-template'" class="empty-state">ไม่พบเทมเพลตที่กำหนดไว้ในแผนวันนี้ · {{ sourceLabel(resolution) }}</p>
  <p v-else class="empty-state">ยังไม่มีแผนสำหรับวันนี้</p>

  <TodayExtraExercise v-if="!state?.active && (canStart || resolution.kind === 'rest' || resolution.kind === 'unplanned')" :date="date" />
  <ScheduleShiftPanel v-if="missedWorkout" :source="missedWorkout" label="ย้ายแผนเมื่อวานมาวันนี้" />
  <UButton :to="{ name: 'plan-day', params: { date } }" block color="neutral" variant="outline"
    icon="i-lucide-pencil" trailing-icon="i-lucide-chevron-right" class="plan-shortcut"
    :ui="{ trailingIcon: 'ms-auto text-muted' }">แก้แผนวันนี้</UButton>
</template>
