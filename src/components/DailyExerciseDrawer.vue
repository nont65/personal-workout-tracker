<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue'
import UDrawer from '@nuxt/ui/components/Drawer.vue'
import { computed, ref, toRaw } from 'vue'
import { validatePrescriptions } from '../domain/library'
import { phases, type ExercisePrescription, type Phase, type PlanData } from '../domain/types'
import { phaseNames } from '../views/workout-labels'
import DurationInput from './DurationInput.vue'

const props = defineProps<{ plan: PlanData; entry?: ExercisePrescription; from?: Phase }>()
const emit = defineEmits<{ cancel: []; confirm: [phase: Phase, entry: ExercisePrescription] }>()
const phase = ref<Phase>(props.from ?? 'main')
const item = ref<ExercisePrescription>(props.entry ? structuredClone(toRaw(props.entry)) : {
  id: crypto.randomUUID(), exerciseId: '', sets: 1, restSeconds: 0, target: { mode: 'reps', reps: 1 },
})
const exercise = computed(() => props.plan.exercises.find(entry => entry.id === item.value.exerciseId))
const error = ref('')

function submit() {
  try {
    validatePrescriptions([item.value], props.plan)
  } catch (cause) {
    error.value = (cause as Error).message
    return
  }
  emit('confirm', phase.value, item.value)
}
</script>

<template>
  <UDrawer :open="true" :title="entry ? 'แก้ไขรายละเอียด' : 'เพิ่มท่าออกกำลังกาย'"
    :ui="{ container: 'max-w-xl mx-auto w-full min-w-0', body: 'min-w-0' }"
    @update:open="!$event && emit('cancel')">
    <template #body>
      <form class="library-form" data-vaul-no-drag @submit.prevent="submit">
        <strong v-if="entry" class="wrap-anywhere">{{ exercise?.name }} · {{ item.target.mode === 'reps' ? 'จำนวนครั้ง' : 'เวลา' }}</strong>
        <label v-else class="plan-field">เลือกท่า
          <select v-model="item.exerciseId" required @change="delete item.preferredZones">
            <option value="" disabled>เลือกจากคลัง</option>
            <option v-for="option in plan.exercises" :key="option.id" :value="option.id">{{ option.name }}</option>
          </select>
        </label>
        <label class="plan-field">ช่วงออกกำลังกาย
          <select v-model="phase">
            <option v-for="option in phases" :key="option" :value="option">{{ phaseNames[option] }}</option>
          </select>
        </label>
        <label v-if="!entry" class="plan-field">วัดผลด้วย
          <select :value="item.target.mode" @change="item.target = ($event.target as HTMLSelectElement).value === 'duration'
            ? { mode: 'duration', durationSeconds: 30 } : { mode: 'reps', reps: 1 }">
            <option value="reps">จำนวนครั้ง</option>
            <option value="duration">เวลา</option>
          </select>
        </label>
        <label class="plan-field">จำนวนเซ็ต<input v-model.number="item.sets" type="number" min="1" step="1" required></label>
        <label v-if="item.target.mode === 'reps'" class="plan-field">จำนวนครั้งต่อเซ็ต
          <input v-model.number="item.target.reps" type="number" min="1" step="1" required>
        </label>
        <DurationInput v-else v-model="item.target.durationSeconds" label="เวลาต่อเซ็ต" positive />
        <DurationInput :model-value="item.restSeconds" label="พักระหว่างเซ็ต" @update:model-value="item.restSeconds = $event ?? 0" />
        <DurationInput v-model="item.restAfterExerciseSeconds" label="พักก่อนท่าถัดไป" />
        <template v-if="exercise?.kind === 'cardio'">
          <UButton v-if="!item.preferredZones" type="button" variant="outline" @click="item.preferredZones = { min: 1, max: 2 }">กำหนดช่วงโซน</UButton>
          <template v-else>
            <label class="plan-field">โซนเริ่มต้น<input v-model.number="item.preferredZones.min" type="number" min="1" max="5" required></label>
            <label class="plan-field">โซนสุดท้าย<input v-model.number="item.preferredZones.max" type="number" min="1" max="5" required></label>
            <UButton type="button" variant="outline" @click="delete item.preferredZones">นำช่วงโซนออก</UButton>
          </template>
        </template>
        <label class="plan-field">หมายเหตุ<input v-model="item.notes" type="text"></label>
        <p v-if="error" role="alert">{{ error }}</p>
        <div class="flex gap-2 w-full pb-4">
          <UButton type="button" color="neutral" variant="outline" @click="emit('cancel')">ยกเลิก</UButton>
          <UButton type="submit" block class="flex-1" :disabled="!exercise">{{ entry ? 'ยืนยันการแก้ไข' : 'เพิ่มท่า' }}</UButton>
        </div>
      </form>
    </template>
  </UDrawer>
</template>
