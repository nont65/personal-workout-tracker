<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue'
import { computed } from 'vue'
import { useWorkout } from '../composables/workout'
import { templateIsScheduled } from '../domain/library'
import { phases, type WorkoutTemplate } from '../domain/types'

const { state, save, saving } = useWorkout()
const plan = computed(() => state.value?.plan)
const scheduled = (template: WorkoutTemplate) => templateIsScheduled(plan.value, template.id)

async function remove(template: WorkoutTemplate) {
  const message = scheduled(template)
    ? `พักใช้ “${template.name}” หรือไม่ ตารางเดิมจะยังใช้เทมเพลตนี้ได้`
    : `ลบ “${template.name}” หรือไม่`
  if (window.confirm(message)) {
    await save({ kind: 'library', action: { kind: 'remove-template', id: template.id } })
  }
}
</script>

<template>
  <UButton :to="{ name: 'plan' }" color="neutral" variant="ghost" icon="i-lucide-arrow-left" class="library-back">กลับหน้าแผน</UButton>
  <div class="library-heading">
    <h1>คลังเทมเพลต</h1>
    <UButton :to="{ name: 'template-new' }" icon="i-lucide-plus">สร้างเทมเพลต</UButton>
  </div>
  <p v-if="!plan?.templates.length">ยังไม่มีเทมเพลตในคลัง</p>
  <ul v-else class="history-list">
    <li v-for="template in plan.templates" :key="template.id" class="empty-state">
      <h2>{{ template.name }}</h2>
      <p>{{ phases.reduce((count, phase) => count + template.phases[phase].length, 0) }} ท่า</p>
      <p v-if="template.archived">พักใช้แล้ว · ตารางเดิมยังใช้ได้เมื่อมีการอ้างถึง</p>
      <p v-if="scheduled(template)">มีตารางอ้างถึงเทมเพลตนี้</p>
      <div class="library-actions">
        <UButton :to="{ name: 'template-edit', params: { id: template.id } }" variant="outline" icon="i-lucide-pencil"
          :aria-label="'แก้ไข ' + template.name">แก้ไข</UButton>
        <UButton color="neutral" variant="outline" type="button" :disabled="saving" @click="save({ kind: 'library', action: { kind: 'copy-template', id: template.id } })">ทำสำเนา</UButton>
        <UButton color="error" variant="soft" v-if="!template.archived || !scheduled(template)" type="button" :disabled="saving" @click="remove(template)">
          {{ scheduled(template) ? 'พักใช้เทมเพลต' : 'ลบเทมเพลต' }}
        </UButton>
      </div>
    </li>
  </ul>
</template>
