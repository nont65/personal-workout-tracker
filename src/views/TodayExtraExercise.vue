<script setup lang="ts">
import UAlert from '@nuxt/ui/components/Alert.vue'
import UButton from '@nuxt/ui/components/Button.vue'
import DurationInput from '../components/DurationInput.vue'
import { computed, nextTick, ref } from 'vue'
import { useWorkout } from '../composables/workout'
import { phases, type Phase } from '../domain/types'
import { phaseNames } from './workout-labels'

const props = defineProps<{ date: string }>()
const { state, save, saving } = useWorkout()
const exercises = computed(() => state.value?.plan?.exercises ?? [])
const open = ref(false)
const exerciseId = ref('')
const phase = ref<Phase>('main')
const sets = ref(1)
const reps = ref(1)
const seconds = ref<number | undefined>(30)
const mode = ref<'reps' | 'duration'>('reps')
const trigger = ref<{ $el: HTMLElement }>()
const selection = ref<HTMLSelectElement>()
const feedback = ref('')

async function show() {
  open.value = true
  feedback.value = ''
  phase.value = 'main'
  await nextTick()
  selection.value?.focus()
}

async function close() {
  open.value = false
  await nextTick()
  trigger.value?.$el.focus()
}

async function submit() {
  const exercise = exercises.value.find(({ id }) => id === exerciseId.value)
  if (!exercise) return
  const target = mode.value === 'reps'
    ? { mode: 'reps' as const, reps: reps.value }
    : { mode: 'duration' as const, durationSeconds: seconds.value }
  const selectedPhase = phase.value
  if (await save({
    kind: 'add-today-exercise', date: props.date, phase: selectedPhase,
    exercise: { exerciseId: exercise.id, sets: sets.value, target, restSeconds: 0 },
  })) {
    feedback.value = `เพิ่ม ${exercise.name} ใน${phaseNames[selectedPhase]}ของวันนี้แล้ว`
    exerciseId.value = ''
    await close()
  }
}
</script>

<template>
  <section class="schedule-shift">
    <UButton v-if="!open" ref="trigger" block color="neutral" variant="outline" icon="i-lucide-plus"
      type="button" :disabled="saving" @click="show">เพิ่มท่าเฉพาะวันนี้</UButton>
    <form v-else class="empty-state" aria-label="เพิ่มท่าเฉพาะวันนี้" @submit.prevent="submit">
      <h2>เพิ่มท่าเฉพาะวันนี้</h2>
      <fieldset v-if="exercises.length" class="today-extra-fields" :disabled="saving">
        <label class="plan-field">เลือกท่า
          <select ref="selection" v-model="exerciseId" required>
            <option value="" disabled>เลือกจากคลัง</option>
            <option v-for="exercise in exercises" :key="exercise.id" :value="exercise.id">{{ exercise.name }}</option>
          </select>
        </label>
        <label class="plan-field">ช่วงออกกำลังกาย
          <select v-model="phase">
            <option v-for="option in phases" :key="option" :value="option">{{ phaseNames[option] }}</option>
          </select>
        </label>
        <label class="plan-field">จำนวนเซ็ต
          <input v-model.number="sets" type="number" min="1" step="1" required>
        </label>
        <label class="plan-field">วัดผลด้วย
          <select v-model="mode">
            <option value="reps">จำนวนครั้ง</option>
            <option value="duration">เวลา</option>
          </select>
        </label>
        <label v-if="mode === 'reps'" class="plan-field">จำนวนครั้งต่อเซ็ต
          <input v-model.number="reps" type="number" min="1" step="1" required>
        </label>
        <DurationInput v-else v-model="seconds" label="เวลาต่อเซ็ต" positive />
      </fieldset>
      <p v-else>เพิ่มท่าใน <RouterLink :to="{ name: 'exercises' }">คลังท่า</RouterLink> ก่อนค่ะ</p>
      <div class="schedule-shift-actions">
        <UButton color="neutral" variant="outline" type="button" :disabled="saving" @click="close">ยกเลิก</UButton>
        <UButton v-if="exercises.length" type="submit" :disabled="saving || !exerciseId">เพิ่มในแผนวันนี้</UButton>
      </div>
    </form>
    <UAlert v-if="feedback" class="mt-3" role="status" variant="soft" color="success" :title="feedback" />
  </section>
</template>

<style scoped>
.today-extra-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
  min-width: 0;
  margin-bottom: 0.75rem;
  padding: 0;
  border: 0;
}
.today-extra-fields label:first-child { grid-column: 1 / -1; }
</style>
