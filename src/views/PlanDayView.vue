<script setup lang="ts">
import UAlert from '@nuxt/ui/components/Alert.vue'
import UButton from '@nuxt/ui/components/Button.vue'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useFormDraft } from '../composables/form-draft'
import { useWorkout } from '../composables/workout'
import { emptyPlan } from '../domain/library'
import ScheduleShiftPanel from './ScheduleShiftPanel.vue'
import { canShiftWorkout } from '../domain/schedule-shift'
import { isLocalDate, localDateAt, weekdayOf } from '../domain/local-date'
import { useConfirmation } from '../composables/confirmation'
import { activeRestriction } from '../domain/daily-workout'
import { affectsToday, applyScheduleChange, canScheduleTemplate, resolveSchedule, ScheduleError, weeklyVersionAt, type ScheduleChange } from '../domain/schedule'
import type { DayAssignment } from '../domain/types'
import { assignmentLabel, formatPlanDate, resolutionLabel, sourceLabel, weekdayNames } from './schedule-labels'

const route = useRoute()
const router = useRouter()
const { state, save, saving } = useWorkout()
const date = isLocalDate(route.params.date) ? route.params.date : undefined
const today = localDateAt(new Date())
const weekday = date && weekdayOf(date)
const back = { name: 'plan', query: date ? { date } : {} }
const blank = emptyPlan()
const plan = computed(() => state.value?.plan ?? blank)
const templates = computed(() => plan.value.templates.filter(canScheduleTemplate))
const current = computed(() => date ? resolveSchedule(date, plan.value) : undefined)
const hasOverride = computed(() => date && plan.value.overrides.some((entry) => entry.date === date))
const { draft, markSaved } = useFormDraft(
  () => undefined,
  (): { kind: ScheduleChange['kind']; assignment: string; effectiveFrom: string } =>
    ({ kind: 'daily', assignment: '', effectiveFrom: date ?? '' }),
)

const action = computed<ScheduleChange | undefined>(() => {
  if (!date) return
  if (draft.value.kind === 'clear') {
    if (hasOverride.value) return { kind: 'clear', date }
    return
  }
  const selection = draft.value.assignment
  if (!selection) return
  const assignment: DayAssignment = selection === 'rest'
    ? { kind: 'rest' }
    : { kind: 'template', templateId: selection.slice('template:'.length) }
  return draft.value.kind === 'permanent'
    ? { kind: 'permanent', date, effectiveFrom: draft.value.effectiveFrom, assignment }
    : { kind: 'daily', date, assignment }
})

const preview = computed(() => {
  if (!action.value) return {}
  try {
    return { updated: applyScheduleChange(plan.value, action.value) }
  } catch (cause) {
    if (!(cause instanceof ScheduleError)) throw cause
    return { message: cause.message }
  }
})
const after = computed(() => date && preview.value.updated && resolveSchedule(date, preview.value.updated))

const affectedVersions = computed(() => {
  const change = action.value
  const updated = preview.value.updated
  if (!updated || change?.kind !== 'permanent' || !weekday) return []
  return updated.scheduleVersions.filter(({ effectiveFrom }) => effectiveFrom >= change.effectiveFrom)
    .map(({ effectiveFrom, days }) => {
      const original = plan.value.scheduleVersions.find((version) => version.effectiveFrom === effectiveFrom)
      const before = (original ?? weeklyVersionAt(effectiveFrom, plan.value.scheduleVersions))?.days[weekday]
      const now = days[weekday]
      return { effectiveFrom, original, before, now }
    })
    .filter(({ effectiveFrom, before, now }) => effectiveFrom === change.effectiveFrom ||
      before?.kind !== now.kind || (before.kind === 'template' && now.kind === 'template' && before.templateId !== now.templateId))
})
const preservedOverrides = computed(() => {
  const change = action.value
  if (!preview.value.updated || change?.kind !== 'permanent') return []
  return plan.value.overrides.filter((entry) => entry.date === date ||
    (entry.date >= change.effectiveFrom && weekdayOf(entry.date) === weekday))
    .sort((a, b) => a.date.localeCompare(b.date))
})

const ask = useConfirmation()
const blocked = computed(() => state.value?.active && (action.value
  ? affectsToday(plan.value, action.value, today) : date === today))

async function submit() {
  const change = action.value
  const revision = state.value?.revision
  if (!preview.value.updated || !change || blocked.value) return
  if (current.value?.kind === 'template' && current.value.defaults && change.kind !== 'permanent'
    && preview.value.updated !== plan.value && !await ask({
      title: date === today ? 'เปลี่ยนแผนวันนี้?' : 'เปลี่ยนแผนวันที่เลือก?',
      description: (date === today ? 'แผนวันนี้' : 'แผนวันที่เลือก') + 'มีรายการท่าที่ปรับไว้ หากเปลี่ยนเป็นแผนใหม่ รายการที่ปรับไว้จะถูกล้าง',
      cancelLabel: 'ยกเลิก', confirmLabel: 'เปลี่ยนแผน', destructive: true,
    })) return
  if (await save({ kind: 'schedule', action: change }, revision)) {
    markSaved()
    await router.push(back)
  }
}
</script>

<template>
  <UButton :to="back" variant="ghost" icon="i-lucide-arrow-left">กลับตารางรายสัปดาห์</UButton>
  <h1>แก้แผนรายวัน</h1>
  <p v-if="!date">วันที่ในลิงก์ไม่ถูกต้อง</p>
  <template v-else>
    <h2 class="plan-display-heading"><time :datetime="date">{{ weekday && weekdayNames[weekday] }} {{ formatPlanDate(date) }}</time></h2>
    <p v-if="current">แผนปัจจุบัน {{ resolutionLabel(current) }} <span v-if="sourceLabel(current)">({{ sourceLabel(current) }})</span></p>
    <ScheduleShiftPanel v-if="(!state?.active || date > today) && date >= today && canShiftWorkout(date, plan)" :source="date" label="เลื่อนไปหนึ่งวัน" />
    <p v-if="state?.active && date === today" role="alert">{{ activeRestriction }}</p>
    <form v-else class="library-form" :inert="saving" @submit.prevent="submit">
      <fieldset class="plan-scope">
        <legend>การเปลี่ยนนี้มีผลเมื่อไร</legend>
        <div class="scope-options">
          <label><input v-model="draft.kind" type="radio" value="daily"> {{ date === today ? 'เฉพาะวันนี้' : 'เฉพาะวันที่เลือก' }}</label>
          <label><input v-model="draft.kind" type="radio" value="permanent"> เปลี่ยนถาวร</label>
          <label v-if="hasOverride || draft.kind === 'clear'"><input v-model="draft.kind" type="radio" value="clear"> ล้างแผนเฉพาะวัน</label>
        </div>
      </fieldset>
      <label v-if="draft.kind === 'permanent'" class="plan-field">วันเริ่มมีผล
        <input v-model="draft.effectiveFrom" type="date" min="0001-01-01" max="9999-12-31" required>
      </label>
      <label v-if="draft.kind !== 'clear'" class="plan-field">แผนใหม่
        <select v-model="draft.assignment" required>
          <option value="" disabled>เลือกวันพักหรือเทมเพลต</option>
          <option value="rest">วันพัก</option>
          <option v-for="template in templates" :key="template.id" :value="'template:' + template.id">{{ template.name }}</option>
        </select>
      </label>
      <UAlert v-if="draft.kind === 'clear' && !hasOverride" role="status" variant="soft" color="neutral" title="วันนี้ไม่มีแผนเฉพาะวันให้ล้างแล้ว" />
      <UAlert v-if="preview.message" role="status" variant="soft" color="warning" :title="preview.message" />
      <section v-if="after" class="plan-day-preview">
        <h3>ผลหลังบันทึก</h3>
        <p v-if="current">ก่อนแก้ {{ resolutionLabel(current) }}</p>
        <p><strong>หลังแก้ {{ resolutionLabel(after) }}</strong><br>วันที่ {{ formatPlanDate(date) }} <span v-if="sourceLabel(after)">({{ sourceLabel(after) }})</span></p>
        <p v-if="draft.kind === 'daily'">การเปลี่ยนนี้มีผลเฉพาะวันที่เลือก ล้างแผนเฉพาะวันได้จากหน้านี้</p>
        <template v-if="draft.kind === 'permanent' && action?.kind === 'permanent' && weekday">
          <p>ตั้งแต่ {{ formatPlanDate(action.effectiveFrom) }} ทุก{{ weekdayNames[weekday] }} ใช้ {{ assignmentLabel(action.assignment, plan) }} ตามแผนประจำ</p>
          <p v-if="!affectedVersions[0]?.before">ตารางที่สร้างในวันเริ่มมีผลจะกำหนดวันอื่นเป็นวันพัก</p>
          <h4>เวอร์ชันตารางที่จะเปลี่ยน</h4>
          <ul>
            <li v-for="version in affectedVersions" :key="version.effectiveFrom">
              {{ version.original ? 'อัปเดตเวอร์ชัน' : 'สร้างเวอร์ชัน' }} {{ formatPlanDate(version.effectiveFrom) }}<br>
              จาก {{ assignmentLabel(version.before, plan) }} เป็น {{ assignmentLabel(version.now, plan) }}
            </li>
          </ul>
          <template v-if="preservedOverrides.length">
            <h4>วันที่ยังใช้แผนเฉพาะวันก่อน</h4>
            <p>ล้างแผนเฉพาะวันของวันที่ต้องการเพื่อกลับไปใช้แผนประจำ</p>
            <ul>
              <li v-for="entry in preservedOverrides" :key="entry.date">
                {{ formatPlanDate(entry.date) }} ({{ assignmentLabel(entry.assignment, plan) }})
              </li>
            </ul>
          </template>
        </template>
      </section>
      <p v-if="blocked" role="alert">{{ activeRestriction }}</p>
      <div class="editor-actions"><UButton block type="submit" :disabled="saving || !!blocked || !preview.updated">{{ draft.kind === 'clear' ? 'ยืนยันล้างแผนเฉพาะวัน' : 'บันทึกแผน' }}</UButton></div>
    </form>
  </template>
</template>
