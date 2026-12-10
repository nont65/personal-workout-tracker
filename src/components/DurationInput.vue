<script setup lang="ts">
import { computed, ref, watch, watchPostEffect } from 'vue'
import { splitDuration } from '../domain/duration-format'

const props = defineProps<{ label: string; positive?: boolean }>()
const model = defineModel<number>()
const secondsInput = ref<HTMLInputElement>()

const { hours, minutes, seconds } = splitDuration(model.value ?? 0)
const units = ref<(number | '')[]>([hours, minutes, seconds])
const labels = ['ชั่วโมง', 'นาที', 'วินาที']
const maximums = [Math.floor(Number.MAX_SAFE_INTEGER / 3600), 59, 59]

const total = computed(() => {
  const values = units.value.map(Number)
  const [hours = 0, minutes = 0, seconds = 0] = values
  const value = hours * 3600 + minutes * 60 + seconds
  return values.every((part, index) => Number.isInteger(part) && part >= 0 && part <= maximums[index]!)
    && Number.isSafeInteger(value) ? value : NaN
})

watch(total, (value) => { model.value = value })
watch(model, (value) => {
  if (Object.is(value, total.value)) return
  const { hours, minutes, seconds } = splitDuration(value ?? 0)
  units.value = [hours, minutes, seconds]
})
watchPostEffect(() => {
  secondsInput.value?.setCustomValidity(props.positive && total.value === 0
    ? 'กรุณากรอกเวลาอย่างน้อย 1 วินาที'
    : Number.isNaN(total.value) ? 'กรุณากรอกระยะเวลาให้ถูกต้อง' : '')
})

function updatePart(index: number, event: Event) {
  const input = event.target as HTMLInputElement
  units.value[index] = input.validity.badInput || input.value !== '' ? input.valueAsNumber : ''
}
</script>

<template>
  <div class="duration-input" role="group" :aria-label="label">
    <span>{{ label }}</span>
    <div class="duration-input-parts">
      <label v-for="(unit, index) in labels" :key="unit">
        {{ unit }}
        <input :ref="element => { if (index === 2) secondsInput = element as HTMLInputElement }"
          type="number" inputmode="numeric" min="0" :max="maximums[index]" step="1"
          :value="units[index]" @input="updatePart(index, $event)">
      </label>
    </div>
  </div>
</template>

<style scoped>
.duration-input { grid-column: 1 / -1; min-width: 0; }
.duration-input-parts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; }
.duration-input-parts input { width: 100%; min-width: 0; }
</style>
