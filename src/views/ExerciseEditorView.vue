<script setup lang="ts">
import UAlert from '@nuxt/ui/components/Alert.vue'
import UButton from '@nuxt/ui/components/Button.vue'
import UInput from '@nuxt/ui/components/Input.vue'
import UTextarea from '@nuxt/ui/components/Textarea.vue'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { revealInvalidField, useFormDraft } from '../composables/form-draft'
import { useWorkout } from '../composables/workout'
import { dailyUsages, templatesUsingExercise } from '../domain/library'
import type { ExerciseDefinition } from '../domain/types'

const { state, saving, save } = useWorkout()
const router = useRouter()
const id = useRoute().params.id as string | undefined
const latest = computed(() => state.value?.plan?.exercises.find((exercise) => exercise.id === id))
const missing = !!id && !latest.value
const daily = computed(() => id ? dailyUsages(state.value?.plan, id) : [])
const usages = computed(() => id ? templatesUsingExercise(state.value?.plan, id) : [])
const { draft, conflict, useLatest, markSaved, payload } = useFormDraft<ExerciseDefinition>(
  () => latest.value,
  () => ({ id: id ?? crypto.randomUUID(), name: '', kind: 'movement', instructions: '' }),
)

async function submit() {
  if (conflict.value || missing) return
  if (await save({ kind: 'library', action: { kind: 'save-exercise', mode: id ? 'edit' : 'create', exercise: payload() } })) {
    markSaved()
    await router.push({ name: 'exercises' })
  }
}
</script>

<template>
  <UButton :to="{ name: 'exercises' }" color="neutral" variant="ghost" icon="i-lucide-arrow-left" class="library-back">กลับคลังท่า</UButton>
  <h1>{{ id ? 'แก้ไขท่า' : 'เพิ่มท่า' }}</h1>
  <p v-if="missing">ไม่พบรายการท่านี้</p>
  <form v-else class="library-form library-editor" :inert="saving" @invalid.capture="revealInvalidField" @submit.prevent="submit">
    <div class="empty-state exercise-fields">
      <p v-if="daily.length" class="library-impact">ใช้ในแผนเฉพาะวัน {{ daily.length }} วัน</p>
      <p v-if="usages.length" class="library-impact">
        เทมเพลตที่จะใช้ค่าที่แก้ในเซสชันใหม่: {{ usages.map(({ name }) => name).join(', ') }}
      </p>
      <UAlert v-if="conflict" role="status" variant="soft" color="warning" title="รายการนี้เปลี่ยนหรือถูกลบในอีกแท็บ">
        <template #actions>
          <UButton color="neutral" variant="outline" v-if="latest" type="button" @click="useLatest">โหลดรายการล่าสุด</UButton>
        </template>
      </UAlert>
      <label>ชื่อท่า <UInput v-model="draft.name" required class="field-control" /></label>
      <label>ประเภทท่า
        <select v-model="draft.kind">
          <option value="movement">ท่าเคลื่อนไหว</option>
          <option value="cardio">คาร์ดิโอ</option>
        </select>
      </label>
      <label>คำแนะนำ <UTextarea v-model="draft.instructions" class="field-control" /></label>
      <details class="ui-disclosure">
        <summary>หมายเหตุและสื่อ <span aria-hidden="true">⌄</span></summary>
        <label>หมายเหตุ <UTextarea v-model="draft.notes" class="field-control" /></label>
        <label>ลิงก์สื่อ HTTPS <UInput v-model="draft.mediaUrl" type="url" class="field-control" aria-describedby="exercise-media-help" /></label>
        <p id="exercise-media-help" class="text-sm text-muted">ใช้ลิงก์รูปภาพโดยตรงเพื่อแสดงตัวอย่างในป๊อปอัปวิธีทำ</p>
      </details>
    </div>
    <div class="editor-actions"><UButton block icon="i-lucide-save" type="submit" :disabled="saving || conflict">บันทึกท่า</UButton></div>
  </form>
</template>
