import { createRouter, type RouterHistory } from 'vue-router'
import TodayView from './views/TodayView.vue'
import HistoryView from './views/HistoryView.vue'
import WorkoutView from './views/WorkoutView.vue'
import PlanView from './views/PlanView.vue'
import PlanDayView from './views/PlanDayView.vue'
import SettingsView from './views/SettingsView.vue'
import ExerciseLibraryView from './views/ExerciseLibraryView.vue'
import ExerciseEditorView from './views/ExerciseEditorView.vue'
import TemplateLibraryView from './views/TemplateLibraryView.vue'
import TemplateEditorView from './views/TemplateEditorView.vue'

export function createAppRouter(history: RouterHistory) {
  return createRouter({
    history,
    routes: [
      { path: '/', name: 'today', component: TodayView },
      { path: '/today/exercises', name: 'daily-workout', component: () => import('./views/DailyWorkoutEditorView.vue') },
      { path: '/workout', name: 'workout', component: WorkoutView },
      { path: '/history', name: 'history', component: HistoryView },
      { path: '/settings', name: 'settings', component: SettingsView },
      { path: '/plan', name: 'plan', component: PlanView },
      { path: '/plan/day/:date', name: 'plan-day', component: PlanDayView },
      { path: '/plan/exercises', name: 'exercises', component: ExerciseLibraryView },
      { path: '/plan/exercises/new', name: 'exercise-new', component: ExerciseEditorView },
      { path: '/plan/exercises/:id/edit', name: 'exercise-edit', component: ExerciseEditorView },
      { path: '/plan/templates', name: 'templates', component: TemplateLibraryView },
      { path: '/plan/templates/new', name: 'template-new', component: TemplateEditorView },
      { path: '/plan/templates/:id/edit', name: 'template-edit', component: TemplateEditorView },
    ],
  })
}
