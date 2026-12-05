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
    <li v-for="template in plan.templates" :key="template.id" class="empty-state compact-item">
      <div class="ui-row library-item">
        <RouterLink :to="{ name: 'template-edit', params: { id: template.id } }" class="ui-list-link">
          <span><strong>{{ template.name }}</strong><small>{{ phases.reduce((count, phase) => count + template.phases[phase].length, 0) }} ท่า</small><small v-if="template.archived">พักใช้แล้ว</small></span>
          <span aria-hidden="true">›</span>
        </RouterLink>
        <details class="ui-menu">
          <summary :aria-label="'ตัวเลือก ' + template.name">⋯</summary>
          <div class="ui-menu-items">
            <UButton color="neutral" variant="outline" type="button" :disabled="saving" @click="save({ kind: 'library', action: { kind: 'copy-template', id: template.id } })">ทำสำเนา</UButton>
            <UButton color="error" variant="soft" v-if="!template.archived || !scheduled(template)" type="button" :disabled="saving" @click="remove(template)">
              {{ scheduled(template) ? 'พักใช้เทมเพลต' : 'ลบเทมเพลต' }}
            </UButton>
            <p v-if="scheduled(template)">มีตารางอ้างถึงเทมเพลตนี้</p>
          </div>
        </details>
      </div>
    </li>
  </ul>
</template>
