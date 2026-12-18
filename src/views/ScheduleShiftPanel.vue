<script setup lang="ts">
import UAlert from '@nuxt/ui/components/Alert.vue'
import UButton from '@nuxt/ui/components/Button.vue'
import { computed, nextTick, ref, useId } from 'vue'
import { useWorkout } from '../composables/workout'
import { localDateAt, shiftLocalDate } from '../domain/local-date'
import { resolveSchedule, ScheduleError } from '../domain/schedule'
import { occupiedScheduleDates, previewScheduleShift, type ScheduleShift } from '../domain/schedule-shift'
import type { LocalDate } from '../domain/types'
import { assignmentLabel, formatPlanDate, resolutionLabel } from './schedule-labels'

const props = defineProps<{ source: LocalDate; label: string }>()
const { state, saving, shiftSchedule } = useWorkout()
const open = ref(false)
const today = ref('')
const mode = ref<ScheduleShift['mode']>('ongoing')
const heading = ref<HTMLElement>()
const section = ref<HTMLElement>()
const headingId = useId()

const action = computed<ScheduleShift>(() => ({ source: props.source, today: today.value, mode: mode.value }))
const preview = computed(() => {
  const current = state.value
  if (!open.value || !current?.plan) return {}
  try {
    return { result: previewScheduleShift(current.plan, action.value, occupiedScheduleDates(current)), revision: current.revision }
  } catch (cause) {
    if (!(cause instanceof ScheduleError)) throw cause
    return { message: cause.message }
  }
})
const rows = computed(() => {
  const plan = state.value?.plan
  const result = preview.value.result
  if (!plan || !result) return []
  const updated = { ...plan, ...result.schedule }
  const dates = [props.source]
  for (let offset = 1; offset <= 7; offset++) {
    const date = shiftLocalDate(props.source, offset)
    if (!date || (result.end && date > result.end)) break
    dates.push(date)
  }
  if (result.end && !dates.includes(result.end)) dates.push(result.end)
  return dates.map(date => ({
    date,
    before: resolutionLabel(resolveSchedule(date, plan)),
    after: resolutionLabel(resolveSchedule(date, updated)),
  }))
})
const nextUnchanged = computed(() => preview.value.result?.end && shiftLocalDate(preview.value.result.end, 1))

async function show() {
  today.value = localDateAt(new Date())
  mode.value = 'ongoing'
  open.value = true
  await nextTick()
  heading.value?.focus()
}

async function close() {
  open.value = false
  await nextTick()
  section.value?.querySelector('button')?.focus()
}

async function confirm() {
  const { result, revision } = preview.value
  if (!result || result.conflicts.length || revision === undefined) return
  if (await shiftSchedule(action.value, revision)) open.value = false
}
</script>

<template>
  <div ref="section" class="schedule-shift">
    <UButton v-if="!open" block color="neutral" variant="outline" icon="i-lucide-calendar-arrow-down"
      type="button" :disabled="saving" @click="show">{{ label }}</UButton>
    <form v-else class="empty-state" :aria-labelledby="headingId" @submit.prevent="confirm">
      <h2 :id="headingId" ref="heading" tabindex="-1">ตรวจผลการเลื่อนแผน</h2>
      <p>วันต้นทาง {{ formatPlanDate(source) }} จะเป็นวันพัก</p>
      <fieldset class="plan-scope" :disabled="saving">
        <legend>เลื่อนวันถัดไปถึงไหน</legend>
        <div class="scope-options">
          <label><input v-model="mode" type="radio" value="ongoing"> เลื่อนต่อข้ามสัปดาห์</label>
          <label><input v-model="mode" type="radio" value="next-rest"> ใช้วันพักถัดไป</label>
        </div>
      </fieldset>

      <UAlert v-if="preview.message" class="my-3" role="status" variant="soft" color="warning" :title="preview.message" />
      <template v-if="preview.result && state?.plan">
        <table class="schedule-shift-table" aria-label="แผนก่อนและหลังเลื่อน">
          <thead><tr><th scope="col">วันที่</th><th scope="col">แผนเดิม</th><th scope="col">หลังเลื่อน</th></tr></thead>
          <tbody>
            <tr v-for="row in rows" :key="row.date">
              <th scope="row"><time :datetime="row.date">{{ formatPlanDate(row.date) }}</time></th>
              <td>{{ row.before }}</td>
              <td>{{ row.after }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="nextUnchanged">ตั้งแต่ {{ formatPlanDate(nextUnchanged) }} ใช้แผนเดิม</p>
        <p v-else-if="preview.result.end">เลื่อนถึง {{ formatPlanDate(preview.result.end) }}</p>
        <p v-else>วันฝึก วันพัก และวันเริ่มใช้ตารางในอนาคตจะเลื่อนต่อเนื่องไปหนึ่งวัน</p>
        <details v-if="preview.result.movedOverrides.length" class="ui-disclosure" open>
          <summary>แผนเฉพาะวันที่ได้รับผล ({{ preview.result.movedOverrides.length }})</summary>
          <ul>
            <li v-for="entry in preview.result.movedOverrides" :key="entry.date">
              {{ assignmentLabel(entry.assignment, state.plan) }}{{ entry.customization ? ' · ปรับรายการท่าแล้ว' : '' }} · {{ formatPlanDate(entry.date) }} →
              {{ entry.target ? formatPlanDate(entry.target) : 'ใช้ช่องวันพักนี้' }}
            </li>
          </ul>
        </details>
        <UAlert v-if="preview.result.conflicts.length" class="my-3" role="alert" variant="soft" color="warning"
          title="เลื่อนไม่ได้เพราะมีเซสชันค้างหรือประวัติ"
          :description="preview.result.conflicts.map(formatPlanDate).join(', ')" />
      </template>
      <div class="schedule-shift-actions">
        <UButton color="neutral" variant="outline" type="button" :disabled="saving" @click="close">ยกเลิก</UButton>
        <UButton type="submit" :disabled="saving || !preview.result || !!preview.result.conflicts.length">ยืนยันการเลื่อน</UButton>
      </div>
    </form>
  </div>
</template>
