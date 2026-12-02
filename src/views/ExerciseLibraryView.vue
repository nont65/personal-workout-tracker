<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue'
import { computed } from 'vue'
import { useWorkout } from '../composables/workout'
import { templatesUsingExercise } from '../domain/library'
import type { ExerciseDefinition } from '../domain/types'

const { state, save, saving } = useWorkout()
const plan = computed(() => state.value?.plan)

async function remove(exercise: ExerciseDefinition) {
  if (!window.confirm(`ลบท่า “${exercise.name}” หรือไม่`)) return
  await save({ kind: 'library', action: { kind: 'remove-exercise', id: exercise.id } })
}
</script>

<template>
  <UButton :to="{ name: 'plan' }" color="neutral" variant="ghost" icon="i-lucide-arrow-left" class="library-back">กลับหน้าแผน</UButton>
  <div class="library-heading">
    <h1>คลังท่า</h1>
    <UButton :to="{ name: 'exercise-new' }" icon="i-lucide-plus">เพิ่มท่า</UButton>
  </div>
  <p v-if="!plan?.exercises.length">ยังไม่มีท่าในคลัง</p>
  <ul v-else class="history-list">
    <li v-for="exercise in plan.exercises" :key="exercise.id" class="empty-state">
      <h2>{{ exercise.name }}</h2>
      <p>{{ exercise.kind === 'cardio' ? 'คาร์ดิโอ' : 'ท่าเคลื่อนไหว' }}</p>
      <div class="library-actions">
        <UButton :to="{ name: 'exercise-edit', params: { id: exercise.id } }" variant="outline" icon="i-lucide-pencil"
          :aria-label="'แก้ไข ' + exercise.name">แก้ไข</UButton>
        <UButton v-if="!templatesUsingExercise(plan, exercise.id).length" color="error" variant="soft" type="button" :disabled="saving" @click="remove(exercise)">ลบท่า</UButton>
      </div>
      <p v-if="templatesUsingExercise(plan, exercise.id).length" class="library-note">ยังลบไม่ได้ เพราะมีเทมเพลตใช้อยู่</p>
    </li>
  </ul>
</template>
