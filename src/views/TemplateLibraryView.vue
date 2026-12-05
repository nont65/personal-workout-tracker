<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue'
import type { DropdownMenuItem } from '@nuxt/ui'
import { computed, defineAsyncComponent } from 'vue'
import { useWorkout } from '../composables/workout'
import { templateIsScheduled } from '../domain/library'
import { phases, type WorkoutTemplate } from '../domain/types'

const { state, save, saving } = useWorkout()
const plan = computed(() => state.value?.plan)
const UDropdownMenu = defineAsyncComponent(() => import('@nuxt/ui/components/DropdownMenu.vue'))
const rows = computed(() => plan.value?.templates.map(template => ({
  template,
  inSchedule: templateIsScheduled(plan.value, template.id),
})) ?? [])

function menuItems(template: WorkoutTemplate, inSchedule: boolean): DropdownMenuItem[] {
  const items: DropdownMenuItem[] = [{
    label: 'ทำสำเนา',
    icon: 'i-lucide-copy',
    onSelect: () => { void save({ kind: 'library', action: { kind: 'copy-template', id: template.id } }) },
  }]
  if (!template.archived || !inSchedule) {
    items.push({
      label: inSchedule ? 'พักใช้เทมเพลต' : 'ลบเทมเพลต',
      icon: inSchedule ? 'i-lucide-archive' : 'i-lucide-trash',
      color: 'error',
      onSelect: () => { void remove(template, inSchedule) },
    })
  }
  return items
}

async function remove(template: WorkoutTemplate, inSchedule: boolean) {
  const message = inSchedule
    ? `พักใช้ “${template.name}” หรือไม่ ตารางเดิมยังใช้ได้ และเทมเพลตนี้จะหายจากตัวเลือกเมื่อจัดแผนใหม่`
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
    <UButton :to="{ name: 'template-new' }" icon="i-lucide-plus" class="size-11 shrink-0 justify-center p-0"
      aria-label="สร้างเทมเพลต" title="สร้างเทมเพลต" />
  </div>
  <p v-if="!rows.length">ยังไม่มีเทมเพลตในคลัง</p>
  <ul v-else class="history-list">
    <li v-for="{ template, inSchedule } in rows" :key="template.id" class="empty-state compact-item">
      <div class="ui-row library-item">
        <RouterLink :to="{ name: 'template-edit', params: { id: template.id } }" class="ui-list-link">
          <span>
            <strong>{{ template.name }}</strong>
            <small>{{ phases.reduce((count, phase) => count + template.phases[phase].length, 0) }} ท่า<template v-if="inSchedule"> · มีในตาราง</template></small>
            <small v-if="template.archived">พักใช้แล้ว</small>
          </span>
        </RouterLink>
        <UDropdownMenu :items="menuItems(template, inSchedule)" :disabled="saving" :modal="false" :content="{ align: 'end' }"
          :ui="{ content: 'w-44 data-[state=closed]:animate-none', item: 'min-h-11 items-center' }">
          <UButton icon="i-lucide-ellipsis-vertical" color="neutral" variant="outline" type="button"
            class="size-11 shrink-0 justify-center p-0" :aria-label="'ตัวเลือก ' + template.name" />
        </UDropdownMenu>
      </div>
    </li>
  </ul>
</template>
