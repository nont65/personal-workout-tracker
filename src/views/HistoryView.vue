<script setup lang="ts">
import UBadge from '@nuxt/ui/components/Badge.vue'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useWorkout } from '../composables/workout'
import { exerciseProgress, formatSetResult, formatTarget } from '../domain/session'
import { PLAN_TIME_ZONE } from '../domain/local-date'
import { phases } from '../domain/types'
import { formatPlanDate } from './schedule-labels'
import { phaseNames } from './workout-labels'

const route = useRoute()
const { state } = useWorkout()
const formatter = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: PLAN_TIME_ZONE })
const history = computed(() => state.value?.history.map((entry) => ({
  ...entry,
  progress: exerciseProgress(entry),
  details: phases.filter((phase) => entry.snapshot.phases[phase].length).map((phase) => ({
    phase,
    items: entry.snapshot.phases[phase].map((item) => ({
      ...item,
      results: entry.results.filter((result) => result.phase === phase && result.itemId === item.itemId),
    })),
  })),
})) ?? [])

function unattemptedLabel(done: number, total: number) {
  return done + 1 === total ? `เซ็ตที่ ${total}` : `เซ็ตที่ ${done + 1}–${total}`
}
</script>

<template>
  <h1>ประวัติ</h1>
  <p v-if="!history.length" class="empty-state">ยังไม่มีประวัติการออกกำลังกาย</p>
  <ul v-else class="history-list">
    <li v-for="entry in history" :key="entry.id" class="empty-state">
      <details :open="route.query.session === entry.id" class="ui-disclosure">
        <summary>
          <span class="history-summary">
            <strong>{{ entry.snapshot.templateName }}</strong>
            <UBadge :color="entry.outcome === 'endedEarly' ? 'warning' : 'success'" variant="soft"
              :class="entry.outcome === 'endedEarly' ? 'history-outcome-early' : 'history-outcome-completed'">
              {{ entry.outcome === 'endedEarly' ? 'จบก่อนกำหนด' : 'เสร็จแล้ว' }}
            </UBadge>
            <time :datetime="entry.finishedAt">{{ formatter.format(new Date(entry.finishedAt)) }}</time>
            <span class="history-counts">
              <span>เสร็จ {{ entry.progress.completed }} ท่า</span>
              <span>ข้าม {{ entry.progress.skipped }} ท่า</span>
              <span v-if="entry.progress.partial">ทำบางส่วน {{ entry.progress.partial }} ท่า</span>
              <span>ยังไม่ถึง {{ entry.progress.total - entry.progress.handled - entry.progress.partial }} ท่า</span>
            </span>
          </span>
          <span aria-hidden="true">⌄</span>
        </summary>
        <p>วันที่ตามแผน <time :datetime="entry.plannedDate">{{ formatPlanDate(entry.plannedDate) }}</time></p>

        <section v-for="{ phase, items } in entry.details" :key="phase">
          <h2>{{ phaseNames[phase] }}</h2>
          <div v-for="item in items" :key="item.itemId">
            <h3>{{ item.name }}</h3>
            <ul>
              <li v-for="result in item.results" :key="result.setNumber">
                <div class="history-set">
                  <strong>เซ็ตที่ {{ result.setNumber }}</strong>
                  <span>{{ result.status === 'done' ? 'ทำจริง ' : '' }}{{ formatSetResult(result) }}</span>
                  <span class="history-target">เป้าหมาย {{ formatTarget(item.target) }}</span>
                </div>
              </li>
              <li v-if="item.results.length < item.sets">
                <div class="history-set">
                  <strong>{{ unattemptedLabel(item.results.length, item.sets) }}</strong>
                  <span>ยังทำไม่ถึง</span>
                  <span class="history-target">เป้าหมาย {{ formatTarget(item.target) }}</span>
                </div>
              </li>
            </ul>
          </div>
        </section>
      </details>
    </li>
  </ul>
</template>
