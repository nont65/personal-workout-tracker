<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue'
import UDropdownMenu from '@nuxt/ui/components/DropdownMenu.vue'
import type { DropdownMenuItem } from '@nuxt/ui'
import { computed, ref } from 'vue'

const props = defineProps<{ canFinishEarly?: boolean; disabled?: boolean }>()
const emit = defineEmits<{ finishEarly: []; cancel: [] }>()
const trigger = ref<{ $el: HTMLElement }>()

defineExpose({ triggerElement: () => trigger.value?.$el })

const items = computed<DropdownMenuItem[]>(() => {
  const cancel: DropdownMenuItem = {
    label: 'ยกเลิกเซสชัน',
    icon: 'i-lucide-x',
    color: 'error',
    onSelect: () => emit('cancel'),
  }
  return props.canFinishEarly
    ? [{ label: 'จบก่อนกำหนด', icon: 'i-lucide-flag', onSelect: () => emit('finishEarly') }, cancel]
    : [cancel]
})
</script>

<template>
  <UDropdownMenu :items="items" :disabled="disabled" :modal="false" :content="{ align: 'end' }"
    :ui="{ content: 'w-44 data-[state=closed]:animate-none', item: 'min-h-11 items-center' }">
    <UButton ref="trigger" icon="i-lucide-ellipsis-vertical" color="neutral" variant="outline" type="button"
      class="size-11 shrink-0 justify-center p-0" aria-label="ตัวเลือกเซสชัน" />
  </UDropdownMenu>
</template>
