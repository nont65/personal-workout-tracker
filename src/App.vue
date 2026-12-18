<script setup lang="ts">
import UAlert from '@nuxt/ui/components/Alert.vue'
import UApp from '@nuxt/ui/components/App.vue'
import UIcon from '@nuxt/ui/components/Icon.vue'
import { th } from '@nuxt/ui/locale'
import UButton from '@nuxt/ui/components/Button.vue'
import { RouterLink, RouterView } from 'vue-router'
import { onMounted, ref } from 'vue'
import ConfirmDialog from './components/ConfirmDialog.vue'
import { provideConfirmation } from './composables/confirmation'
import { provideFormDrafts } from './composables/form-draft'
import { usePwa } from './composables/pwa'
import { provideWorkout } from './composables/workout'

const { state, error, loading, load, saving, hasActiveWorkout, canUndoShift, undoScheduleShift } = provideWorkout()
const confirmation = ref<InstanceType<typeof ConfirmDialog>>()
provideConfirmation((options, trigger) => confirmation.value?.ask(options, trigger) ?? Promise.resolve(false))
const dirtyDraft = provideFormDrafts()
const { enabled, offline, update, postponed, applying, updateError, installHelp, applyUpdate } = usePwa(async () => {
  try {
    if (await hasActiveWorkout()) return 'จบหรือยกเลิกเซสชันค้างก่อนอัปเดต'
  } catch {
    return 'ตรวจเซสชันค้างไม่ได้ กรุณาลองอัปเดตอีกครั้ง'
  }
  if (saving.value || loading.value) return 'รอให้การบันทึกหรือโหลดข้อมูลเสร็จก่อนอัปเดต'
  return dirtyDraft.value ? 'บันทึกหรือทิ้งการแก้ไขในหน้านี้ก่อนอัปเดต' : ''
})
const navigation = [
  { name: 'today', label: 'วันนี้', icon: 'i-lucide-house' },
  { name: 'plan', label: 'แผน', icon: 'i-lucide-calendar-days' },
  { name: 'history', label: 'ประวัติ', icon: 'i-lucide-history' },
  { name: 'settings', label: 'ตั้งค่า', icon: 'i-lucide-settings' },
] as const

onMounted(load)
</script>

<template>
  <UApp :locale="th" :toaster="null">
    <ConfirmDialog ref="confirmation" />
    <header v-if="$route.name !== 'workout'" class="shell">
      <p class="app-name"><UIcon name="i-lucide-dumbbell" aria-hidden="true" /> Personal Workout Tracker</p>
      <nav class="main-nav" aria-label="เมนูหลัก">
        <RouterLink v-for="item in navigation" :key="item.name" :to="{ name: item.name }"
          :aria-current="item.name === $route.name || (item.name === 'today' && $route.name === 'daily-workout') ? 'page' : item.name === 'plan' && $route.path.startsWith('/plan/') ? 'true' : undefined">
          <UIcon :name="item.icon" aria-hidden="true" />
          {{ item.label }}
        </RouterLink>
      </nav>
    </header>
    <main class="shell" :class="{ 'workout-shell': $route.name === 'workout' }">
      <section v-if="enabled && (update || updateError) && (!postponed || $route.name === 'settings')" class="empty-state pwa-notice" aria-label="อัปเดตแอป">
        <UAlert v-if="update" class="mb-3" role="status" variant="soft" color="info" :title="update === 'waiting' ? 'มีเวอร์ชันใหม่พร้อมอัปเดต' : 'เวอร์ชันใหม่พร้อมเปิดใช้ในแท็บนี้'" />
        <p v-if="state?.active">จบหรือยกเลิกเซสชันค้างก่อนอัปเดต</p>
        <p v-else-if="dirtyDraft">บันทึกหรือทิ้งการแก้ไขในหน้านี้ก่อนอัปเดต</p>
        <UAlert v-if="updateError" class="mb-3" role="alert" variant="soft" color="error" :title="updateError" />
        <div v-if="update" class="library-actions">
          <UButton type="button" :disabled="applying || saving || loading || dirtyDraft" @click="applyUpdate">
            {{ applying ? 'กำลังอัปเดต…' : update === 'waiting' ? 'อัปเดตตอนนี้' : 'เปิดเวอร์ชันใหม่' }}
          </UButton>
          <UButton color="neutral" variant="outline" v-if="!postponed" type="button" :disabled="applying" @click="postponed = true">อัปเดตภายหลัง</UButton>
        </div>
      </section>
      <UAlert v-if="error" class="mb-3" role="alert" variant="soft" color="error" :title="error" />
      <p v-if="loading" role="status">กำลังโหลดข้อมูล…</p>
      <template v-else-if="state">
        <UAlert v-if="canUndoShift && ['today', 'plan', 'plan-day'].includes(String($route.name))"
          role="status" variant="soft" color="success" title="เลื่อนแผนแล้ว" orientation="horizontal" class="schedule-shift-result">
          <template #actions>
            <UButton type="button" color="neutral" variant="outline" :disabled="saving" @click="undoScheduleShift">ย้อนการเลื่อน</UButton>
          </template>
        </UAlert>
        <RouterView :key="$route.path" />
      </template>
      <UButton color="neutral" variant="outline" v-else type="button" @click="load">ลองโหลดใหม่</UButton>
      <section v-if="enabled && $route.name === 'settings'" class="empty-state pwa-notice pwa-install" aria-labelledby="install-heading">
        <h2 id="install-heading">การติดตั้งและออฟไลน์</h2>
        <p role="status">{{ offline === 'ready' ? 'พร้อมใช้ออฟไลน์' : offline === 'preparing' ? 'กำลังเตรียมไฟล์สำหรับใช้ออฟไลน์' : 'เตรียมใช้ออฟไลน์ไม่สำเร็จ' }}</p>
        <p>{{ installHelp }}</p>
      </section>
    </main>
  </UApp>
</template>
