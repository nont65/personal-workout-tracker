<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue'
import { computed, nextTick } from 'vue'
import { useWorkout } from '../composables/workout'
import { restorePageFocus, useConfirmation } from '../composables/confirmation'
import { dailyUsages, templatesUsingExercise } from '../domain/library'
import type { ExerciseDefinition } from '../domain/types'

const { state, save, saving } = useWorkout()
const ask = useConfirmation()
const plan = computed(() => state.value?.plan)
const rows = computed(() => plan.value?.exercises.map(exercise => ({
  exercise,
  daily: dailyUsages(plan.value, exercise.id).length,
  usedBy: templatesUsingExercise(plan.value, exercise.id).length,
})) ?? [])

async function remove(exercise: ExerciseDefinition, event: MouseEvent) {
  const trigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined
  const revision = state.value?.revision
  if (!await ask({
    title: `ลบท่า “${exercise.name}” หรือไม่`,
    description: 'แอปจะลบท่านี้ออกจากคลัง ประวัติที่บันทึกไว้จะยังอยู่',
    cancelLabel: 'เก็บท่านี้ไว้',
    confirmLabel: 'ลบท่า',
    destructive: true,
  }, trigger)) return
  if (await save({ kind: 'library', action: { kind: 'remove-exercise', id: exercise.id } }, revision)) {
    await nextTick()
    restorePageFocus(trigger)
  }
}
</script>

<template>
  <UButton :to="{ name: 'plan' }" color="neutral" variant="ghost" icon="i-lucide-arrow-left" class="library-back">กลับหน้าแผน</UButton>
  <div class="library-heading">
    <h1>คลังท่า</h1>
    <UButton :to="{ name: 'exercise-new' }" icon="i-lucide-plus" class="size-11 shrink-0 justify-center p-0"
      aria-label="เพิ่มท่า" title="เพิ่มท่า" />
  </div>
  <p v-if="!rows.length">ยังไม่มีท่าในคลัง</p>
  <ul v-else class="history-list">
    <li v-for="{ exercise, daily, usedBy } in rows" :key="exercise.id" class="empty-state compact-item">
      <div class="ui-row library-item">
        <RouterLink :to="{ name: 'exercise-edit', params: { id: exercise.id } }" class="ui-list-link">
          <span>
            <strong>{{ exercise.name }}</strong>
            <small>{{ exercise.kind === 'cardio' ? 'คาร์ดิโอ' : 'ท่าเคลื่อนไหว' }}<template v-if="usedBy"> · ใช้ใน {{ usedBy }} เทมเพลต</template><template v-if="daily"> · แผนเฉพาะวัน {{ daily }} วัน</template></small>
          </span>
        </RouterLink>
        <UButton v-if="!usedBy && !daily" color="error" variant="ghost" type="button" icon="i-lucide-trash-2" class="size-11 shrink-0 justify-center p-0"
          :aria-label="'ลบท่า ' + exercise.name" title="ลบท่า" :disabled="saving" @click="remove(exercise, $event)" />
      </div>
    </li>
  </ul>
</template>
