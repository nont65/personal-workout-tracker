<script setup lang="ts">
import UAlert from '@nuxt/ui/components/Alert.vue'
import USwitch from '@nuxt/ui/components/Switch.vue'
import UButton from '@nuxt/ui/components/Button.vue'
import { computed, ref } from 'vue'
import { useFormDraft } from '../composables/form-draft'
import { playRestSound, prepareRestSound, supportsRestSound, supportsRestVibration } from '../composables/rest-alerts'
import { useWorkout } from '../composables/workout'
import { emptyPlan } from '../domain/library'
import { PLAN_TIME_ZONE } from '../domain/local-date'
import BackupPanel from './BackupPanel.vue'

const { state, save, saving } = useWorkout()
const defaultSettings = emptyPlan().settings
const saved = computed(() => {
  const { keepScreenAwake, soundEnabled, vibrationEnabled } = state.value?.plan?.settings ?? defaultSettings
  return { keepScreenAwake, soundEnabled, vibrationEnabled }
})
const { draft, conflict, markSaved, payload, useLatest } = useFormDraft(
  () => saved.value,
  () => saved.value,
)
const soundSupported = supportsRestSound()
const vibrationSupported = supportsRestVibration()
const wakeLockSupported = !!navigator.wakeLock
const status = ref('')

async function savePreferences() {
  status.value = ''
  if (conflict.value) return
  if (await save({ kind: 'settings', preferences: payload() })) {
    refreshSettings()
    status.value = 'บันทึกการตั้งค่าแล้ว'
  }
}

function refreshSettings() {
  markSaved()
  useLatest()
}

async function testSound() {
  status.value = await prepareRestSound() && playRestSound()
    ? 'เล่นเสียงตัวอย่างแล้ว'
    : 'เล่นเสียงไม่สำเร็จ ใช้ข้อความบนหน้าจอได้ค่ะ'
}
</script>

<template>
  <h1>ตั้งค่า</h1>
  <p>เขตเวลาแผน {{ PLAN_TIME_ZONE }}</p>
  <form class="library-form" :inert="saving" @submit.prevent="savePreferences">
    <UAlert v-if="conflict" role="status" variant="soft" color="warning" title="การตั้งค่าเปลี่ยนในอีกแท็บ">
      <template #actions>
        <UButton color="neutral" variant="outline" type="button" @click="useLatest">โหลดการตั้งค่าล่าสุด</UButton>
      </template>
    </UAlert>
    <section class="empty-state preferences">
      <h2>ระหว่างฝึก</h2>
      <USwitch v-model="draft.keepScreenAwake" label="ค้างหน้าจอขณะออกกำลังกาย" class="preference" />
      <p v-if="!wakeLockSupported">เบราว์เซอร์นี้ไม่รองรับการค้างหน้าจอ</p>
      <template v-if="soundSupported">
        <USwitch v-model="draft.soundEnabled" label="เล่นเสียงเมื่อครบเวลาพัก" class="preference" />
        <UButton color="neutral" variant="outline" type="button" @click="testSound">ทดลองเสียง</UButton>
      </template>
      <USwitch v-if="vibrationSupported" v-model="draft.vibrationEnabled" label="สั่นเมื่อครบเวลาพัก" class="preference" />
      <UButton block type="submit" :disabled="saving || conflict">บันทึกการตั้งค่า</UButton>
    </section>
  </form>
  <UAlert v-if="status" class="mt-3" role="status" variant="soft" color="neutral" :title="status" />
  <BackupPanel @restored="refreshSettings" />
</template>
