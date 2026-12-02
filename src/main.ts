import { createApp } from 'vue'
import { createWebHashHistory } from 'vue-router'
import ui from '@nuxt/ui/vue-plugin'
import './style.css'
import App from './App.vue'
import { createAppRouter } from './router'

createApp(App).use(createAppRouter(createWebHashHistory(import.meta.env.BASE_URL))).use(ui).mount('#app')
