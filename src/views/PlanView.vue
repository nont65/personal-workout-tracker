<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue'
import { computed, nextTick } from 'vue'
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

async function goToToday() {
  if (selectedDate.value !== today) await router.push({ name: 'plan', query: { date: today } })
  await nextTick()
  const row = document.getElementById('plan-today')
  row?.scrollIntoView({ block: 'nearest' })
  row?.focus({ preventScroll: true })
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
        <time :datetime="first">{{ formatPlanDate(first) }}</time> ถึง
        <time :datetime="last">{{ formatPlanDate(last) }}</time>
      </p>
      <UButton color="neutral" variant="outline" icon="i-lucide-chevron-right" aria-label="สัปดาห์ถัดไป"
        title="สัปดาห์ถัดไป" type="button" :disabled="!next" @click="next && goToDate(next)" />
    </div>
    <div class="schedule-date">
      <label for="plan-date">ไปที่วันที่</label>
      <div class="schedule-date-actions">
        <input id="plan-date" type="date" min="0001-01-01" max="9999-12-31" :value="selectedDate" @change="selectDate">
        <UButton color="neutral" variant="soft" type="button" @click="goToToday">
          กลับวันนี้
        </UButton>
      </div>
    </div>
  </div>

  <ul class="history-list compact-week">
    <li v-for="{ date, resolution, weekday } in rows" :key="date">
      <RouterLink :id="date === today ? 'plan-today' : undefined" :to="{ name: 'plan-day', params: { date } }"
        class="ui-list-link" :class="{ 'week-day-selected': date === selectedDate || date === today }"
        :aria-current="date === today ? 'date' : undefined">
        <span>
          <strong>{{ date === today ? 'วันนี้' : weekday }} <time :datetime="date">{{ formatPlanDate(date) }}</time></strong>
          <small v-if="date === selectedDate && date !== today">วันที่เลือก</small>
          <span class="block">{{ resolutionLabel(resolution) }}</span>
          <span v-if="resolution.kind !== 'unplanned'" class="plan-row-source">{{ sourceLabel(resolution) }}</span>
        </span>
      </RouterLink>
    </li>
  </ul>
  <nav class="plan-library-links" aria-label="คลังสำหรับจัดแผน">
    <UButton :to="{ name: 'templates' }" color="neutral" variant="outline" icon="i-lucide-layout-template"
      class="plan-shortcut">คลังเทมเพลต</UButton>
    <UButton :to="{ name: 'exercises' }" color="neutral" variant="outline" icon="i-lucide-dumbbell"
      class="plan-shortcut">คลังท่า</UButton>
  </nav>
</template>
