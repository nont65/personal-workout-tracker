<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue'
import UInput from '@nuxt/ui/components/Input.vue'
import UTextarea from '@nuxt/ui/components/Textarea.vue'
import { computed, reactive } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useFormDraft } from '../composables/form-draft'
import { useWorkout } from '../composables/workout'
import { phases, singleTarget, type ExercisePrescription, type Phase, type WorkoutTemplate } from '../domain/types'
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
const selections = reactive({ warmup: '', main: '', cooldown: '' })
const exerciseFor = (item: ExercisePrescription) => exercises.value.find((exercise) => exercise.id === item.exerciseId)

function add(phase: Phase) {
  const exerciseId = selections[phase]
  if (!exercises.value.some((exercise) => exercise.id === exerciseId)) return
  draft.value.phases[phase].push({
    id: crypto.randomUUID(), exerciseId, sets: 1, restSeconds: 0, target: { mode: 'reps', reps: 1 },
  })
  selections[phase] = ''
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
  <form v-else class="library-form library-editor" :inert="saving" @submit.prevent="submit">
    <p v-if="draft.archived">เทมเพลตนี้พักใช้แล้ว</p>
    <div v-if="conflict" role="status">
      รายการนี้เปลี่ยนหรือถูกลบในอีกแท็บ
      <UButton color="neutral" variant="outline" v-if="latest" type="button" @click="useLatest">โหลดรายการล่าสุด</UButton>
    </div>
    <label>ชื่อเทมเพลต <UInput v-model="draft.name" required class="field-control" /></label>
    <UButton v-if="!exercises.length" :to="{ name: 'exercise-new' }" variant="soft" icon="i-lucide-plus">เพิ่มท่าในคลัง</UButton>
    <section v-for="phase in phases" :key="phase" class="empty-state template-phase">
      <h2>{{ phaseNames[phase] }}</h2>
      <fieldset v-for="(item, index) in draft.phases[phase]" :key="item.id">
        <legend>{{ index + 1 }}. {{ exerciseFor(item)?.name ?? 'ไม่พบชื่อท่า' }}</legend>
        <div class="library-actions">
          <UButton color="neutral" variant="outline" type="button" :disabled="index === 0" @click="move(phase, index, index - 1)">เลื่อนขึ้น</UButton>
          <UButton color="neutral" variant="outline" type="button" :disabled="index === draft.phases[phase].length - 1" @click="move(phase, index, index + 1)">เลื่อนลง</UButton>
          <UButton color="neutral" variant="outline" type="button" @click="draft.phases[phase].splice(index, 1)">นำท่าออก</UButton>
        </div>
        <div class="template-fields">
          <label>จำนวนเซ็ต <input v-model.number="item.sets" type="number" min="1" step="1" required></label>
          <label>ประเภทเป้าหมาย
            <select :value="singleTarget(item.target).mode" @change="changeMode(item, ($event.target as HTMLSelectElement).value as 'reps' | 'duration')">
              <option value="reps">จำนวนครั้ง</option>
              <option value="duration">เวลา</option>
            </select>
          </label>
          <label v-if="item.target.mode === 'reps'">จำนวนครั้ง <input v-model.number="item.target.reps" type="number" min="1" step="1" required></label>
          <label v-if="item.target.mode !== 'reps'">
            เวลาเป้าหมาย (วินาที)
            <input :value="item.target.durationSeconds" type="number" min="1" step="1" required
              @input="item.target.durationSeconds = ($event.target as HTMLInputElement).value === '' ? undefined : ($event.target as HTMLInputElement).valueAsNumber">
          </label>
          <label>พักระหว่างเซ็ต (วินาที) <input v-model.number="item.restSeconds" type="number" min="0" step="1" required></label>
          <label>พักก่อนท่าถัดไป (วินาที) <input :value="item.restAfterExerciseSeconds ?? 0" type="number" min="0" step="1" required @input="item.restAfterExerciseSeconds = ($event.target as HTMLInputElement).valueAsNumber"></label>
          <label class="template-notes">หมายเหตุ <UTextarea v-model="item.notes" class="field-control" /></label>
        </div>
        <template v-if="exerciseFor(item)?.kind === 'cardio' || item.preferredZones">
          <UButton color="neutral" variant="outline" v-if="!item.preferredZones" type="button" @click="item.preferredZones = { min: 1, max: 2 }">กำหนดช่วงโซน</UButton>
          <template v-else>
            <label>โซนเริ่มต้น <input v-model.number="item.preferredZones.min" type="number" min="1" max="5" step="1" required></label>
            <label>โซนสุดท้าย <input v-model.number="item.preferredZones.max" type="number" min="1" max="5" step="1" required></label>
            <UButton color="neutral" variant="outline" type="button" @click="delete item.preferredZones">นำช่วงโซนออก</UButton>
          </template>
        </template>
      </fieldset>
      <div v-if="exercises.length" class="library-actions template-add">
        <label>เลือกท่า · {{ phaseNames[phase] }}
          <select v-model="selections[phase]">
            <option value="">เลือกจากคลัง</option>
            <option v-for="exercise in exercises" :key="exercise.id" :value="exercise.id">{{ exercise.name }}</option>
          </select>
        </label>
        <UButton color="neutral" variant="outline" icon="i-lucide-plus" type="button" :disabled="!selections[phase]" @click="add(phase)">เพิ่มท่า</UButton>
      </div>
    </section>
    <UButton icon="i-lucide-save" type="submit" :disabled="saving || conflict">บันทึกเทมเพลต</UButton>
  </form>
</template>
