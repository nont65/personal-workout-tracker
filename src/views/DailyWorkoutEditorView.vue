<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue'
import UDropdownMenu from '@nuxt/ui/components/DropdownMenu.vue'
import UBadge from '@nuxt/ui/components/Badge.vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import DailyExerciseDrawer from '../components/DailyExerciseDrawer.vue'
import { useConfirmation } from '../composables/confirmation'
import { useFormDraft } from '../composables/form-draft'
import { useWorkout } from '../composables/workout'
import { activeRestriction, applyEntry, emptyWorkout, moveEntry } from '../domain/daily-workout'
import { localDateAt } from '../domain/local-date'
import { resolveSchedule } from '../domain/schedule'
import { supportsSession } from '../domain/session'
import { phases, type ExercisePrescription, type Phase } from '../domain/types'
import { formatPlanDate } from './schedule-labels'
import { phaseNames, prescriptionLabel } from './workout-labels'

const router = useRouter()
const ask = useConfirmation()
const { state, saving, save, dailySaved } = useWorkout()
const date = localDateAt(new Date())
const plan = computed(() => state.value?.plan)
const selected = computed(() => {
  if (!plan.value) return
  const result = resolveSchedule(date, plan.value)
  if (result.kind === 'template' && supportsSession(result.template, plan.value.exercises)) return result
})
const form = ref<{ from?: Phase; entry?: ExercisePrescription }>()
const failure = ref(false)
const { draft, dirty, conflict, payload, markSaved } = useFormDraft(
  () => selected.value?.template,
  () => ({ id: '', name: '', archived: false, phases: { warmup: [], main: [], cooldown: [] } }),
  {
    pending: computed(() => !!form.value),
    warning: {
      title: 'มีการเปลี่ยนแปลงที่ยังไม่บันทึก',
      description: 'หากออกจากหน้านี้ การเปลี่ยนแปลงที่ยังไม่ได้บันทึกจะถูกยกเลิก',
      cancelLabel: 'แก้ไขต่อ', confirmLabel: 'ออกโดยไม่บันทึก', destructive: true,
    },
  },
)
const count = computed(() => phases.reduce((sum, phase) => sum + draft.value.phases[phase].length, 0))
const names = computed(() => new Map(plan.value?.exercises.map(entry => [entry.id, entry.name])))
const today = { name: 'today' }

function confirmEntry(phase: Phase, item: ExercisePrescription) {
  applyEntry(draft.value.phases, phase, item, form.value?.from)
  form.value = undefined
}

async function reset() {
  const current = selected.value
  if (!current || !await ask({
    title: 'คืนค่ารายการท่าเดิม?',
    description: 'รายการท่าที่ปรับไว้จะถูกคืนค่าเป็นรายการเดิมของแผนที่เลือก การเปลี่ยนแปลงจะมีผลเมื่อกดบันทึกแผนวันนี้',
    cancelLabel: 'ยกเลิก', confirmLabel: 'คืนค่า',
  })) return
  draft.value.phases = structuredClone((current.defaults ?? current.template).phases)
}

async function submit() {
  if (!count.value || form.value || saving.value || state.value?.active || conflict.value) return
  const data = payload()
  failure.value = !await save({ kind: 'customize', date, templateId: data.id, phases: data.phases })
  if (!failure.value) {
    markSaved()
    dailySaved.value = true
    await router.replace(today)
  }
}
</script>

<template>
  <UButton :to="today" variant="ghost" icon="i-lucide-arrow-left">กลับหน้าวันนี้</UButton>
  <h1>จัดการท่าวันนี้</h1>
  <p v-if="state?.active" role="alert">{{ activeRestriction }}</p>
  <p v-else-if="!selected || !plan">ยังไม่มีแผนที่พร้อมแก้ไขวันนี้</p>
  <div v-else class="daily-editor">
    <p>{{ formatPlanDate(date) }} · {{ draft.name }}</p>
    <p class="text-muted">การเปลี่ยนแปลงมีผลเฉพาะวันนี้</p>
    <div class="flex gap-3">{{ count }} ท่า <UBadge v-if="dirty" variant="soft" color="primary">ยังไม่บันทึก</UBadge></div>
    <p v-if="conflict" role="alert">แผนเปลี่ยนในอีกแท็บ กรุณาตรวจรายการแล้วเปิดแผนล่าสุดก่อนแก้ไขอีกครั้ง</p>
    <div :inert="saving">
      <section v-for="phase in phases" :key="phase" class="my-5">
        <h2>{{ phaseNames[phase] }}</h2>
        <p v-if="!draft.phases[phase].length" class="text-muted">ยังไม่มีรายการ</p>
        <article v-for="(item, index) in draft.phases[phase]" :key="item.id" class="daily-row">
          <div class="min-w-0 flex-1">
            <strong>{{ names.get(item.exerciseId) }}</strong>
            <div class="text-muted text-sm">{{ prescriptionLabel(item) }}</div>
          </div>
          <div class="flex gap-1">
            <UButton v-for="step in ([-1, 1] as const)" :key="step" color="neutral" variant="outline"
              :icon="step === -1 ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down'"
              :aria-label="(step === -1 ? 'เลื่อนขึ้น ' : 'เลื่อนลง ') + names.get(item.exerciseId)"
              :disabled="!draft.phases[phase][index + step]" @click="moveEntry(draft.phases[phase], item.id, step)" />
            <UDropdownMenu :modal="false" :content="{ align: 'end' }" :ui="{ item: 'min-h-11 items-center' }"
              :items="[
                { label: 'แก้ไขรายละเอียด', icon: 'i-lucide-pencil', onSelect: () => form = { from: phase, entry: item } },
                { label: 'เอาออกจากวันนี้', icon: 'i-lucide-minus', color: 'error', onSelect: () => draft.phases[phase].splice(index, 1) },
              ]">
              <UButton icon="i-lucide-ellipsis-vertical" color="neutral" variant="ghost" :aria-label="'ตัวเลือก ' + names.get(item.exerciseId)" />
            </UDropdownMenu>
          </div>
        </article>
      </section>
      <UButton block variant="outline" icon="i-lucide-plus" @click="form = {}">เพิ่มท่าออกกำลังกาย</UButton>
      <UButton block variant="ghost" color="neutral" icon="i-lucide-rotate-ccw" class="my-3" @click="reset">คืนค่ารายการท่าเดิม</UButton>
      <p v-if="!count" role="alert">{{ emptyWorkout }}</p>
      <p v-if="failure" role="alert">ไม่สามารถบันทึกแผนได้ กรุณาลองใหม่</p>
      <div class="editor-actions flex gap-2">
        <UButton :to="today" color="neutral" variant="outline">ยกเลิก</UButton>
        <UButton block class="flex-1 min-h-13" :disabled="!count || !!form || conflict || saving" @click="submit">บันทึกแผนวันนี้</UButton>
      </div>
    </div>
    <DailyExerciseDrawer v-if="form" v-bind="form" :plan="plan" @cancel="form = undefined" @confirm="confirmEntry" />
  </div>
</template>

<style scoped>
.daily-editor { overflow-wrap: anywhere; }
.daily-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-top: 0.5rem;
  padding: 0.75rem;
  background: var(--ui-bg);
  border: 1px solid var(--ui-border);
  border-radius: 0.75rem;
}
.daily-row button { width: 44px; height: 44px; justify-content: center; padding: 0; }
.daily-row button:disabled { opacity: 0.35; }
@media (max-width: 23rem) {
  .daily-row { flex-direction: column; align-items: stretch; }
  .daily-row > :last-child { justify-content: flex-end; }
}
</style>
