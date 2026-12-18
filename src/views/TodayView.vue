<script setup lang="ts">
import UBadge from '@nuxt/ui/components/Badge.vue'
import UAlert from '@nuxt/ui/components/Alert.vue'
import UCard from '@nuxt/ui/components/Card.vue'
import UButton from '@nuxt/ui/components/Button.vue'
import { computed, defineAsyncComponent, nextTick, onUnmounted, ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { useWorkout } from '../composables/workout'
import { restorePageFocus, useConfirmation } from '../composables/confirmation'
import { localDateAt, PLAN_TIME_ZONE, shiftLocalDate } from '../domain/local-date'
import { canShiftWorkout, occupiedScheduleDates } from '../domain/schedule-shift'
import TodayExtraExercise from './TodayExtraExercise.vue'
import ScheduleShiftPanel from './ScheduleShiftPanel.vue'
import { resolveSchedule } from '../domain/schedule'
import ExerciseProgress from './ExerciseProgress.vue'
import { phases } from '../domain/types'
import { prescriptionLabel, phaseNames } from './workout-labels'
import { exerciseAt, supportsSession } from '../domain/session'
import { sourceLabel } from './schedule-labels'

const SessionMenu = defineAsyncComponent(() => import('./SessionMenu.vue'))
const router = useRouter()
const { state, dailySaved, saving, start, save, prepareWorkoutSound } = useWorkout()
onUnmounted(() => { dailySaved.value = false })
const ask = useConfirmation()
const sessionMenu = ref<{ triggerElement: () => HTMLElement | undefined }>()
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
    return items.length ? [{ phase, entries: items.map(item => ({
      id: item.id, name: plan.exercises.find(exercise => exercise.id === item.exerciseId)?.name ?? 'ไม่พบชื่อท่า',
      label: prescriptionLabel(item),
    })) }] : []
  })
})

async function begin() {
  const displayedDate = date.value
  now.value = new Date()
  if (await start(displayedDate)) await router.push({ name: 'workout' })
}

async function discard() {
  const session = state.value?.active
  const trigger = sessionMenu.value?.triggerElement()
  if (!session || !await ask({
    title: 'ยกเลิกเซสชันหรือไม่',
    description: 'แอปจะล้างความคืบหน้าของเซสชันนี้',
    cancelLabel: 'เก็บเซสชันไว้',
    confirmLabel: 'ยกเลิกเซสชัน',
    destructive: true,
  }, trigger)) return
  if (await save({ kind: 'discard', id: session.id })) {
    await nextTick()
    restorePageFocus(trigger)
  }
}
</script>

<template>
  <h1>วันนี้</h1>
  <UAlert v-if="dailySaved" class="mb-3" role="status" color="success" variant="soft" title="บันทึกแผนวันนี้เรียบร้อยแล้ว" />
  <p class="today-date"><time :datetime="date">{{ formatter.format(now) }}</time></p>

  <UCard v-if="state?.active" class="today-card">
    <div class="ui-row">
      <h2 class="plan-display-heading">{{ state.active.snapshot.templateName }}</h2>
      <SessionMenu ref="sessionMenu" :disabled="saving" @cancel="discard" />
    </div>
    <p class="today-context">เซสชันค้าง</p>
    <p v-if="current && position">{{ state.active.step === 'rest' ? 'ถัดไป ' : '' }}{{ current.name }}<br>เซ็ตที่ {{ position.setNumber }} จาก {{ current.sets }}</p>
    <p v-else-if="state.active.step === 'readyToFinish'">พร้อมจบการออกกำลังกาย</p>
    <ExerciseProgress :session="state.active" />
    <UButton block class="today-primary" icon="i-lucide-play" :to="{ name: 'workout' }" @click="prepareWorkoutSound">ทำต่อ</UButton>
  </UCard>

  <UCard v-else-if="resolution.kind === 'template'" class="today-card">
    <h2 class="plan-display-heading">{{ resolution.template.name }}</h2>
    <p class="today-context">{{ sourceLabel(resolution) }}</p>
    <UBadge v-if="resolution.defaults" variant="soft">ปรับเฉพาะวันนี้</UBadge>
    <p>{{ preview.reduce((count, group) => count + group.entries.length, 0) }} ท่า</p>
    <UButton v-if="canStart" block class="today-primary" size="lg" icon="i-lucide-play" type="button" :disabled="saving" @click="begin">เริ่มออกกำลังกาย</UButton>
    <p v-else>ตรวจรายการท่าในเทมเพลตก่อนเริ่ม</p>
    <details v-if="preview.length" open class="today-preview ui-disclosure">
      <summary>ดูรายการท่าวันนี้ <span aria-hidden="true">⌄</span></summary>
      <section v-for="group in preview" :key="group.phase" class="mt-3">
        <h3>{{ phaseNames[group.phase] }}</h3>
        <p v-for="entry in group.entries" :key="entry.id" class="wrap-anywhere">{{ entry.name }}<br><span class="text-muted">{{ entry.label }}</span></p>
      </section>
    </details>
  </UCard>
  <UCard v-else-if="resolution.kind === 'rest'" class="today-card"><h2>วันนี้เป็นวันพัก</h2><p>{{ sourceLabel(resolution) }}</p><UButton :to="{ name: 'plan' }" variant="outline">ดูแผนสัปดาห์นี้</UButton></UCard>
  <p v-else-if="resolution.kind === 'missing-template'" class="empty-state">ไม่พบเทมเพลตที่กำหนดไว้ในแผนวันนี้ · {{ sourceLabel(resolution) }}</p>
  <p v-else class="empty-state">ยังไม่มีแผนสำหรับวันนี้</p>

  <UButton v-if="!state?.active && canStart" :to="{ name: 'daily-workout' }" block variant="outline"
    icon="i-lucide-list-ordered" class="plan-shortcut mb-3">จัดการท่าวันนี้</UButton>
  <TodayExtraExercise v-if="!state?.active && (resolution.kind === 'rest' || resolution.kind === 'unplanned')" :date="date" />
  <ScheduleShiftPanel v-if="missedWorkout && !state?.active" :source="missedWorkout" label="ย้ายแผนเมื่อวานมาวันนี้" />
  <UButton v-if="!state?.active" :to="{ name: 'plan-day', params: { date } }" block color="neutral" variant="outline"
    icon="i-lucide-pencil" trailing-icon="i-lucide-chevron-right" class="plan-shortcut"
    :ui="{ trailingIcon: 'ms-auto text-muted' }">เปลี่ยนแผนวันนี้</UButton>
</template>
