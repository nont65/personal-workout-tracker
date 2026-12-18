<script setup lang="ts">
import UAlert from '@nuxt/ui/components/Alert.vue'
import UButton from '@nuxt/ui/components/Button.vue'
import { computed, nextTick, ref, shallowRef } from 'vue'
import { trackFormDraft } from '../composables/form-draft'
import { useWorkout } from '../composables/workout'
import { BackupError, checkBackupSize, parseBackup, type WorkoutBackup } from '../domain/backup'
import { PLAN_TIME_ZONE } from '../domain/local-date'
import ConfirmDialog from '../components/ConfirmDialog.vue'

const { state, saving, save, exportBackup } = useWorkout()
const emit = defineEmits<{ restored: [] }>()
const preview = shallowRef<{ fileName: string; backup: WorkoutBackup; revision: number }>()
const fileInput = ref<HTMLInputElement>()
const previewHeading = ref<HTMLElement>()
const confirmationDialog = ref<InstanceType<typeof ConfirmDialog>>()
const reading = ref(false)
const exporting = ref(false)
trackFormDraft(computed(() => reading.value || exporting.value || !!preview.value))
const error = ref('')
const status = ref('')
const formatTime = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: PLAN_TIME_ZONE })

async function download() {
  if (exporting.value) return
  exporting.value = true
  error.value = ''
  status.value = ''
  try {
    const backup = await exportBackup()
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' })
    checkBackupSize(blob.size)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `personal-workout-tracker-${backup.exportedAt.replaceAll(':', '-')}.json`
    document.body.append(link)
    try {
      link.click()
      status.value = 'เตรียมไฟล์สำรองแล้ว ตรวจในรายการดาวน์โหลดค่ะ'
    } finally {
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
  } catch (cause) {
    error.value = cause instanceof BackupError ? cause.message : 'ส่งออกไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง'
  } finally {
    exporting.value = false
  }
}

async function selectFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  const revision = state.value?.revision
  if (!file || reading.value || revision === undefined) return

  const previousFocus = document.activeElement
  preview.value = undefined
  reading.value = true
  error.value = ''
  status.value = ''
  try {
    checkBackupSize(file.size)
    preview.value = { fileName: file.name, backup: parseBackup(await file.text()), revision }
  } catch (cause) {
    error.value = cause instanceof BackupError ? cause.message : 'อ่านไฟล์สำรองไม่สำเร็จ กรุณาเลือกไฟล์อีกครั้ง'
  } finally {
    reading.value = false
    await nextTick()
    if (document.activeElement === document.body || document.activeElement === previousFocus) previewHeading.value?.focus()
  }
}

async function cancelPreview() {
  preview.value = undefined
  status.value = 'ยกเลิกการนำเข้าแล้ว'
  await nextTick()
  fileInput.value?.focus()
}

async function restore(mode: 'plan' | 'full', event: MouseEvent) {
  const pending = preview.value
  if (!pending || saving.value || state.value?.active) return

  const full = mode === 'full'
  const accepted = await confirmationDialog.value?.ask({
    title: full ? 'กู้คืนข้อมูลทั้งชุดหรือไม่' : 'นำเข้าเฉพาะแผนหรือไม่',
    description: full
      ? 'แอปจะแทนที่แผน คลัง การตั้งค่า และประวัติในเครื่องด้วยข้อมูลในไฟล์ การแก้ไขที่ยังไม่ได้บันทึกในหน้านี้จะถูกล้างด้วย'
      : 'แอปจะแทนที่ตารางฝึก เทมเพลต และคลังท่าด้วยข้อมูลในไฟล์ ประวัติและการตั้งค่าในเครื่องจะยังอยู่',
    cancelLabel: 'กลับไปตรวจไฟล์',
    confirmLabel: full ? 'กู้คืนทั้งชุด' : 'นำเข้าเฉพาะแผน',
    destructive: full,
  }, event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined)
  if (!accepted || preview.value !== pending || saving.value || state.value?.active) return

  error.value = ''
  status.value = ''
  if (await save({ kind: 'restore', backup: pending.backup, mode }, pending.revision)) {
    preview.value = undefined
    status.value = mode === 'plan'
      ? 'นำเข้าแผนแล้ว ประวัติและการตั้งค่าเดิมยังอยู่'
      : 'กู้คืนแผน การตั้งค่า และประวัติเรียบร้อยแล้ว'
    if (mode === 'full') emit('restored')
    await nextTick()
    if (document.activeElement === document.body) fileInput.value?.focus()
    return
  }

  const revision = state.value?.revision
  if (revision !== undefined && revision !== pending.revision) {
    preview.value = { ...pending, revision }
    error.value = 'ข้อมูลในเครื่องเปลี่ยนแล้ว ตรวจไฟล์และยืนยันอีกครั้งหากยังต้องการแทนที่'
  }
}
</script>

<template>
  <section class="empty-state backup-panel" aria-labelledby="backup-heading">
    <ConfirmDialog ref="confirmationDialog" />
    <h2 id="backup-heading">สำรองและกู้คืนข้อมูล</h2>
    <p>ไฟล์ JSON มีแผน คลัง การตั้งค่า และประวัติที่บันทึกเสร็จแล้ว</p>
    <UButton block class="backup-action" color="neutral" variant="outline" icon="i-lucide-download" type="button" :disabled="exporting" @click="download">ส่งออกไฟล์สำรอง</UButton>
    <label class="backup-file">นำเข้าจากไฟล์ JSON
      <input ref="fileInput" type="file" accept=".json,application/json" :disabled="reading || saving" @change="selectFile">
    </label>
    <UAlert v-if="reading" class="mt-3" role="status" variant="soft" color="neutral" title="กำลังตรวจไฟล์สำรอง…" />
    <UAlert v-if="error" class="mt-3" role="alert" variant="soft" color="error" :title="error" />
    <UAlert v-if="status" class="mt-3" role="status" variant="soft" color="neutral" :title="status" />
    <section v-if="preview" class="backup-preview" aria-labelledby="backup-preview-heading">
      <h3 id="backup-preview-heading" ref="previewHeading" tabindex="-1">ตรวจข้อมูลก่อนนำเข้า</h3>
      <p class="backup-filename">{{ preview.fileName }}</p>
      <p>ส่งออกเมื่อ <time :datetime="preview.backup.exportedAt">{{ formatTime.format(new Date(preview.backup.exportedAt)) }}</time></p>
      <ul>
        <li>ท่าออกกำลังกาย {{ preview.backup.plan.exercises.length }} รายการ</li>
        <li>เทมเพลต {{ preview.backup.plan.templates.length }} รายการ</li>
        <li>วันที่ปรับรายการท่า {{ preview.backup.plan.overrides.filter(entry => entry.customization).length }} วัน</li>
        <li>ประวัติในไฟล์ {{ preview.backup.history.length }} รายการ</li>
      </ul>
      <p>นำเข้าเฉพาะแผนจะแทนที่ตารางฝึก เทมเพลต และคลังท่า โดยเก็บประวัติและการตั้งค่าในเครื่องไว้ การกู้คืนทั้งชุดจะแทนที่ข้อมูลทั้งหมด รวมถึงประวัติและการตั้งค่า</p>
      <p v-if="state?.active">
        จบหรือยกเลิกเซสชันค้างก่อนนำเข้าข้อมูล
        <RouterLink :to="{ name: 'today' }">กลับหน้าวันนี้</RouterLink>
      </p>
      <div class="library-actions">
        <UButton type="button" :disabled="saving || !!state?.active" @click="restore('plan', $event)">นำเข้าเฉพาะแผน</UButton>
        <UButton color="error" variant="outline" class="backup-restore" type="button" :disabled="saving || !!state?.active" @click="restore('full', $event)">กู้คืนทั้งชุด</UButton>
        <UButton color="neutral" variant="ghost" type="button" :disabled="saving" @click="cancelPreview">ยกเลิก</UButton>
      </div>
    </section>
  </section>
</template>
