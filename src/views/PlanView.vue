<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useWorkout } from '../composables/workout'
import { datesInWeek, isLocalDate, localDateAt, shiftLocalDate, weekdayOf } from '../domain/local-date'
import { resolveSchedule } from '../domain/schedule'
import type { LocalDate } from '../domain/types'
import { formatPlanDate, resolutionLabel, sourceLabel, weekdayNames } from './schedule-labels'

const route = useRoute()
const router = useRouter()
const { state } = useWorkout()
const today = localDateAt(new Date())
const selectedDate = computed(() => isLocalDate(route.query.date) ? route.query.date : today)
const dates = computed(() => datesInWeek(selectedDate.value))
const first = computed(() => dates.value[0]!)
const last = computed(() => dates.value[dates.value.length - 1]!)
const previous = computed(() => shiftLocalDate(first.value, -7))
const next = computed(() => shiftLocalDate(first.value, 7))
const rows = computed(() => dates.value.map((date) => {
  const plan = state.value?.plan
  const resolution = plan ? resolveSchedule(date, plan) : { kind: 'unplanned' } as const
  return { date, resolution, weekday: weekdayNames[weekdayOf(date)] }
}))

function goToDate(date: LocalDate) {
  if (date !== selectedDate.value) void router.push({ name: 'plan', query: { date } })
}

function selectDate(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.validity.valid && isLocalDate(input.value)) goToDate(input.value)
  else input.value = selectedDate.value
}
</script>

<template>
  <h1>แผนรายสัปดาห์</h1>
  <div class="schedule-toolbar empty-state">
    <div class="schedule-week">
      <UButton color="neutral" variant="outline" icon="i-lucide-chevron-left" aria-label="สัปดาห์ก่อน"
        title="สัปดาห์ก่อน" type="button" :disabled="!previous" @click="previous && goToDate(previous)" />
      <p aria-live="polite">
        <time :datetime="first">{{ formatPlanDate(first) }}</time> –
        <time :datetime="last">{{ formatPlanDate(last) }}</time>
      </p>
      <UButton color="neutral" variant="outline" icon="i-lucide-chevron-right" aria-label="สัปดาห์ถัดไป"
        title="สัปดาห์ถัดไป" type="button" :disabled="!next" @click="next && goToDate(next)" />
    </div>
    <div class="schedule-date">
      <label for="plan-date">ไปที่วันที่</label>
      <div class="schedule-date-actions">
        <input id="plan-date" type="date" min="0001-01-01" max="9999-12-31" :value="selectedDate" @change="selectDate">
        <UButton color="neutral" variant="soft" type="button" :disabled="selectedDate === today" @click="goToDate(today)">
          กลับวันนี้
        </UButton>
      </div>
    </div>
  </div>
  <nav class="library-actions plan-library-links" aria-label="คลังสำหรับจัดแผน">
    <UButton :to="{ name: 'templates' }" variant="soft" icon="i-lucide-layout-template">คลังเทมเพลต</UButton>
    <UButton :to="{ name: 'exercises' }" variant="soft" icon="i-lucide-dumbbell">คลังท่า</UButton>
  </nav>
  <ul class="history-list">
    <li v-for="{ date, resolution, weekday } in rows" :key="date" class="empty-state week-day"
      :class="{ 'week-day-selected': date === selectedDate }">
      <div>
        <h2><time :datetime="date" :aria-current="date === today ? 'date' : undefined">{{ weekday }} {{ formatPlanDate(date) }}</time></h2>
        <p>{{ resolutionLabel(resolution) }}
          <span v-if="resolution.kind !== 'unplanned'">· {{ sourceLabel(resolution) }}</span>
        </p>
      </div>
      <UButton :to="{ name: 'plan-day', params: { date } }" variant="outline" icon="i-lucide-pencil"
        :aria-label="'แก้แผน ' + weekday + ' ' + formatPlanDate(date)">แก้แผน</UButton>
    </li>
  </ul>
</template>
