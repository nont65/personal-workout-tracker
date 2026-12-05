<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue'
import UInput from '@nuxt/ui/components/Input.vue'
import UTextarea from '@nuxt/ui/components/Textarea.vue'
import { computed, nextTick, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { revealInvalidField, useFormDraft } from '../composables/form-draft'
import { useWorkout } from '../composables/workout'
import { phases, singleTarget, type ExercisePrescription, type Phase, type WorkoutTemplate } from '../domain/types'
import { formatTarget } from '../domain/session'
import { phaseNames } from './workout-labels'

const { state, saving, save } = useWorkout()
const router = useRouter()
const id = useRoute().params.id as string | undefined
const latest = computed(() => state.value?.plan?.templates.find((template) => template.id === id))
const missing = !!id && !latest.value
const exercises = computed(() => state.value?.plan?.exercises ?? [])
const { draft, conflict, useLatest, markSaved, payload } = useFormDraft<WorkoutTemplate>(
  () => latest.value,
  () => ({ id: id ?? crypto.randomUUID(), name: '', archived: false, phases: { warmup: [], main: [], cooldown: [] } }),
)
const picker = ref<HTMLDialogElement>()
const pickerPhase = ref<Phase>('warmup')
const selection = ref('')
const exerciseFor = (item: ExercisePrescription) => exercises.value.find((exercise) => exercise.id === item.exerciseId)

function openPicker(phase: Phase) {
  pickerPhase.value = phase
  selection.value = ''
  picker.value?.showModal()
}

function add() {
  if (saving.value || conflict.value) return
  const phase = pickerPhase.value
  const exerciseId = selection.value
  if (!exercises.value.some((exercise) => exercise.id === exerciseId)) return
  const itemId = crypto.randomUUID()
  draft.value.phases[phase].push({
    id: itemId, exerciseId, sets: 1, restSeconds: 0, target: { mode: 'reps', reps: 1 },
  })
  picker.value?.close()
  void nextTick(() => {
    const item = document.getElementById('prescription-' + itemId)
    if (item instanceof HTMLDetailsElement) {
      item.open = true
      item.querySelector('summary')?.focus()
    }
  })
}

function move(phase: Phase, from: number, to: number) {
  const items = draft.value.phases[phase]
  const item = items[from]
  if (!item || to < 0 || to >= items.length) return
  items.splice(from, 1)
  items.splice(to, 0, item)
}

function changeMode(item: ExercisePrescription, mode: 'reps' | 'duration') {
  const reps = 'reps' in item.target ? item.target.reps : 1
  const durationSeconds = item.target.mode === 'reps' ? undefined : item.target.durationSeconds
  if (mode === 'reps') item.target = { mode, reps }
  if (mode === 'duration') item.target = { mode, durationSeconds }
}

async function submit() {
  if (conflict.value || missing) return
  const template = payload()
  for (const phase of phases) {
    for (const item of template.phases[phase]) item.target = singleTarget(item.target)
  }
  if (await save({ kind: 'library', action: { kind: 'save-template', mode: id ? 'edit' : 'create', template } })) {
    markSaved()
    await router.push({ name: 'templates' })
  }
}
</script>

<template>
  <UButton :to="{ name: 'templates' }" color="neutral" variant="ghost" icon="i-lucide-arrow-left" class="library-back">กลับคลังเทมเพลต</UButton>
  <h1>{{ id ? 'แก้ไขเทมเพลต' : 'สร้างเทมเพลต' }}</h1>
  <p v-if="missing">ไม่พบเทมเพลตนี้</p>
  <form v-else class="library-form library-editor" :inert="saving" @invalid.capture="revealInvalidField" @submit.prevent="submit">
    <p v-if="draft.archived">เทมเพลตนี้พักใช้แล้ว</p>
    <div v-if="conflict" role="status">
      รายการนี้เปลี่ยนหรือถูกลบในอีกแท็บ
      <UButton color="neutral" variant="outline" v-if="latest" type="button" @click="useLatest">โหลดรายการล่าสุด</UButton>
    </div>
    <label>ชื่อเทมเพลต <UInput v-model="draft.name" required class="field-control" /></label>
    <UButton v-if="!exercises.length" :to="{ name: 'exercise-new' }" variant="soft" icon="i-lucide-plus">เพิ่มท่าในคลัง</UButton>
    <details v-for="phase in phases" :key="phase" class="empty-state template-phase ui-disclosure">
      <summary><strong>{{ phaseNames[phase] }}</strong><span>{{ draft.phases[phase].length }} ท่า ⌄</span></summary>
      <details v-for="(item, index) in draft.phases[phase]" :id="'prescription-' + item.id" :key="item.id" class="prescription ui-disclosure">
        <summary><span><strong>{{ exerciseFor(item)?.name ?? 'ไม่พบชื่อท่า' }}</strong><small>{{ item.sets }} เซ็ต × {{ formatTarget(item.target) }}</small></span><span aria-hidden="true">⌄</span></summary>
        <div class="ui-row prescription-actions" role="group" aria-label="จัดการท่าในเทมเพลต">
          <div class="library-actions">
            <UButton color="neutral" variant="outline" type="button" icon="i-lucide-arrow-up" class="size-11 justify-center p-0"
              aria-label="เลื่อนขึ้น" title="เลื่อนขึ้น" :disabled="index === 0" @click="move(phase, index, index - 1)" />
            <UButton color="neutral" variant="outline" type="button" icon="i-lucide-arrow-down" class="size-11 justify-center p-0"
              aria-label="เลื่อนลง" title="เลื่อนลง" :disabled="index === draft.phases[phase].length - 1" @click="move(phase, index, index + 1)" />
          </div>
          <UButton color="error" variant="ghost" type="button" icon="i-lucide-list-minus" class="size-11 shrink-0 justify-center p-0"
            aria-label="นำท่าออกจากเทมเพลต" title="นำท่าออกจากเทมเพลต" @click="draft.phases[phase].splice(index, 1)" />
        </div>
        <div class="template-fields">
          <label class="template-target-type">ประเภทเป้าหมาย
            <select :value="singleTarget(item.target).mode" @change="changeMode(item, ($event.target as HTMLSelectElement).value as 'reps' | 'duration')">
              <option value="reps">จำนวนครั้ง</option>
              <option value="duration">เวลา</option>
            </select>
          </label>
          <label>จำนวนเซ็ต <input v-model.number="item.sets" type="number" min="1" step="1" required></label>
          <label v-if="item.target.mode === 'reps'">จำนวนครั้ง <input v-model.number="item.target.reps" type="number" min="1" step="1" required></label>
          <label v-if="item.target.mode !== 'reps'">
            เวลาเป้าหมาย (วินาที)
            <input :value="item.target.durationSeconds" type="number" min="1" step="1" required
              @input="item.target.durationSeconds = ($event.target as HTMLInputElement).value === '' ? undefined : ($event.target as HTMLInputElement).valueAsNumber">
          </label>
          <label>พักระหว่างเซ็ต (วินาที) <input v-model.number="item.restSeconds" type="number" min="0" step="1" required></label>
          <label>พักก่อนท่าถัดไป (วินาที) <input :value="item.restAfterExerciseSeconds ?? 0" type="number" min="0" step="1" required @input="item.restAfterExerciseSeconds = ($event.target as HTMLInputElement).valueAsNumber"></label>
        </div>
        <details class="ui-disclosure prescription-extra">
          <summary>รายละเอียดเพิ่มเติม <span aria-hidden="true">⌄</span></summary>
          <label>หมายเหตุ <UTextarea v-model="item.notes" class="field-control" /></label>
          <template v-if="exerciseFor(item)?.kind === 'cardio' || item.preferredZones">
            <UButton color="neutral" variant="outline" v-if="!item.preferredZones" type="button" @click="item.preferredZones = { min: 1, max: 2 }">กำหนดช่วงโซน</UButton>
            <template v-else>
              <label>โซนเริ่มต้น <input v-model.number="item.preferredZones.min" type="number" min="1" max="5" step="1" required></label>
              <label>โซนสุดท้าย <input v-model.number="item.preferredZones.max" type="number" min="1" max="5" step="1" required></label>
              <UButton color="neutral" variant="outline" type="button" @click="delete item.preferredZones">นำช่วงโซนออก</UButton>
            </template>
          </template>
        </details>
      </details>
      <UButton v-if="exercises.length" block type="button" variant="outline" icon="i-lucide-plus" aria-haspopup="dialog" @click="openPicker(phase)">เพิ่มท่าจากคลัง</UButton>
    </details>
    <div class="editor-actions"><UButton block icon="i-lucide-save" type="submit" :disabled="saving || conflict">บันทึกเทมเพลต</UButton></div>
  </form>
  <dialog ref="picker" class="ui-dialog" aria-labelledby="exercise-picker-title">
    <div class="ui-row">
      <h2 id="exercise-picker-title">เพิ่มท่าจากคลัง</h2>
      <UButton type="button" icon="i-lucide-x" variant="ghost" aria-label="ปิด" @click="picker?.close()" />
    </div>
    <label>เลือกท่า
      <select v-model="selection" autofocus>
        <option value="">เลือกจากคลัง</option>
        <option v-for="exercise in exercises" :key="exercise.id" :value="exercise.id">{{ exercise.name }}</option>
      </select>
    </label>
    <UButton block type="button" :disabled="!selection || saving || conflict" @click="add">เพิ่มท่า</UButton>
  </dialog>
</template>
