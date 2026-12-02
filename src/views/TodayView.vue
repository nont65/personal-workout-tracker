<script setup lang="ts">
import UCard from '@nuxt/ui/components/Card.vue'
import UButton from '@nuxt/ui/components/Button.vue'
import { computed, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { useWorkout } from '../composables/workout'
import { localDateAt, PLAN_TIME_ZONE } from '../domain/local-date'
import { resolveSchedule } from '../domain/schedule'
import { supportsSession } from '../domain/session'
import { sourceLabel } from './schedule-labels'

const router = useRouter()
const { state, saving, start, discard, prepareWorkoutSound } = useWorkout()
const now = shallowRef(new Date())
const date = computed(() => localDateAt(now.value))
const formatter = new Intl.DateTimeFormat('th-TH', { dateStyle: 'full', timeZone: PLAN_TIME_ZONE })
const resolution = computed(() => state.value?.plan
  ? resolveSchedule(date.value, state.value.plan)
  : { kind: 'unplanned' } as const)
const canStart = computed(() => {
  const plan = state.value?.plan
  const today = resolution.value
  return !!plan && today.kind === 'template' && supportsSession(today.template, plan.exercises)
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
    <p class="eyebrow">กำลังทำ</p>
    <h2>{{ state.active.snapshot.templateName }}</h2>
    <div class="library-actions">
      <UButton :to="{ name: 'workout' }" @click="prepareWorkoutSound">ทำต่อ</UButton>
      <UButton color="error" variant="soft" type="button" :disabled="saving" @click="discard">ยกเลิกเซสชัน</UButton>
    </div>
  </UCard>

  <UCard v-else-if="resolution.kind === 'template'" class="today-card">
    <p class="eyebrow">{{ sourceLabel(resolution) }}</p>
    <h2>{{ resolution.template.name }}</h2>
    <UButton v-if="canStart" block size="lg" icon="i-lucide-play" type="button" :disabled="saving" @click="begin">เริ่มออกกำลังกาย</UButton>
    <p v-else>ตรวจรายการท่าในเทมเพลตก่อนเริ่ม</p>
  </UCard>
  <p v-else-if="resolution.kind === 'rest'" class="empty-state">วันนี้เป็นวันพัก · {{ sourceLabel(resolution) }}</p>
  <p v-else-if="resolution.kind === 'missing-template'" class="empty-state">ไม่พบเทมเพลตที่กำหนดไว้ในแผนวันนี้ · {{ sourceLabel(resolution) }}</p>
  <p v-else class="empty-state">ยังไม่มีแผนสำหรับวันนี้</p>

  <UButton :to="{ name: 'plan-day', params: { date } }" variant="outline" icon="i-lucide-pencil">แก้แผนวันนี้</UButton>
</template>
