<script setup lang="ts">
import { computed } from 'vue'
import { exerciseProgress, type ActiveSession } from '../domain/session'

const props = defineProps<{ session: ActiveSession }>()
const progress = computed(() => exerciseProgress(props.session))
</script>

<template>
  <div v-if="progress.total" class="exercise-progress">
    <div class="ui-row">
      <span>ความคืบหน้าเซสชัน</span>
      <strong>{{ progress.handled }} / {{ progress.total }} ท่า</strong>
    </div>
    <progress aria-label="ท่าที่ผ่านแล้ว รวมท่าที่ข้าม" :value="progress.handled" :max="progress.total" />
    <small v-if="progress.skipped">ข้ามแล้ว {{ progress.skipped }} ท่า</small>
  </div>
</template>
