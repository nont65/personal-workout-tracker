<script setup lang="ts">
import USwitch from '@nuxt/ui/components/Switch.vue'
import UButton from '@nuxt/ui/components/Button.vue'
import { computed, ref } from 'vue'
import { useFormDraft } from '../composables/form-draft'
import { playRestSound, prepareRestSound } from '../composables/rest-alerts'
import { useWorkout } from '../composables/workout'
import { PLAN_TIME_ZONE } from '../domain/local-date'
import BackupPanel from './BackupPanel.vue'

const { state, save, saving } = useWorkout()
const saved = computed(() => {
  const settings = state.value?.plan?.settings
  if (!settings) return
  const { keepScreenAwake, soundEnabled, vibrationEnabled } = settings
  return { keepScreenAwake, soundEnabled, vibrationEnabled }
})
const { draft, conflict, markSaved, payload, useLatest } = useFormDraft(
  () => saved.value,
  () => ({ keepScreenAwake: false, soundEnabled: false, vibrationEnabled: false }),
)
const soundSupported = typeof window.AudioContext === 'function'
const vibrationSupported = typeof navigator.vibrate === 'function'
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
    <div v-if="conflict" role="status">
      การตั้งค่าเปลี่ยนในอีกแท็บ
      <UButton color="neutral" variant="outline" type="button" @click="useLatest">โหลดการตั้งค่าล่าสุด</UButton>
    </div>
    <USwitch v-model="draft.keepScreenAwake" label="ค้างหน้าจอขณะออกกำลังกาย" class="preference" />
    <p v-if="!wakeLockSupported">เบราว์เซอร์นี้ไม่รองรับการค้างหน้าจอ</p>
    <USwitch v-model="draft.soundEnabled" label="เล่นเสียงเมื่อครบเวลาพัก" class="preference" />
    <p v-if="!soundSupported">เบราว์เซอร์นี้ไม่รองรับเสียงแจ้งเตือน</p>
    <UButton color="neutral" variant="outline" type="button" :disabled="!soundSupported" @click="testSound">ทดลองเสียง</UButton>
    <USwitch v-model="draft.vibrationEnabled" label="สั่นเมื่อครบเวลาพัก" class="preference" />
    <p v-if="!vibrationSupported">เบราว์เซอร์นี้ไม่รองรับการสั่น</p>
    <UButton type="submit" :disabled="saving || conflict">บันทึกการตั้งค่า</UButton>
  </form>
  <p v-if="status" role="status">{{ status }}</p>
  <BackupPanel @restored="refreshSettings" />
</template>
